import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import WebSocket from 'ws'
import {
  addTurn,
  createSession,
  readSession,
  save,
} from '../src/server/records'
import { endVoice, handleVoiceEvent, heardVoice } from '../src/server/realtime'

type Link = Parameters<typeof handleVoiceEvent>[1]
type Sent = {
  type: string
  response?: {
    metadata: { stage: string }
    input: { content?: { text: string }[] }[]
  }
}

function drainedReply(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'playback-wait-'))
  const { s } = createSession('voice')
  const sent: Sent[] = []
  const link: Link = {
    sessionId: s.id,
    call: 'test',
    started: true,
    ready: Promise.resolve(),
    seen: new Set(),
    socket: {
      readyState: WebSocket.OPEN,
      send: (msg: string) => sent.push(JSON.parse(msg)),
    } as unknown as WebSocket,
    ttl: setTimeout(() => {}, 1),
  }
  const registry = globalThis as unknown as {
    patientVoiceLinks: Map<string, Link>
  }
  registry.patientVoiceLinks ??= new Map()
  registry.patientVoiceLinks.set(s.id, link)
  t.after(() => registry.patientVoiceLinks.delete(s.id))
  const turn = addTurn(s, 'previous', 'Could you describe it?', 'voice')
  turn.responseId = 'patient'
  turn.streamStartedAt = Date.now()
  turn.outputTranscript = 'It feels tight.'
  turn.audit = {
    model: 'local-test',
    status: 'verified',
    supported: [],
    deviations: [],
  }
  save(s)
  link.current = {
    key: 'prior',
    item: turn.id,
    input: 'voice',
    stage: 'answer',
    at: Date.now(),
    response: 'patient',
    done: true,
  }
  const receive = (e: Parameters<typeof handleVoiceEvent>[2]) =>
    handleVoiceEvent(s.id, link, e)
  // The student starts talking in the last moment of the reply.
  receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  receive({ type: 'input_audio_buffer.committed', item_id: 'mic' })
  receive({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
  // Recognition finishes once the interview is listening again.
  const recognize = () =>
    receive({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'mic',
      transcript: 'Where does it hurt?',
    })
  const gates = () =>
    sent.filter(
      (e) =>
        e.type === 'response.create' && e.response?.metadata.stage === 'gate',
    )
  return { s, link, sent, gates, recognize }
}

test('the next gate waits for /heard so its history contains the reply just played', (t) => {
  const c = drainedReply(t)
  assert.equal(c.gates().length, 0)
  assert.equal(c.link.current?.item, 'previous')
  t.mock.timers.tick(100)
  heardVoice(readSession(c.s.id), 'patient', 900)
  assert.equal(c.link.current?.item, 'mic')
  c.recognize()
  const gates = c.gates()
  assert.equal(gates.length, 1)
  assert.equal(c.link.current?.item, 'mic')
  const history = JSON.parse(
    gates[0].response!.input[0].content![0].text,
  ).previousConversation
  assert.deepEqual(history, [
    { student: 'Could you describe it?', patient: 'It feels tight.' },
  ])
  assert.equal(readSession(c.s.id).turns[0].status, 'delivered')
  // The timer was cancelled: nothing resumes a second time.
  t.mock.timers.tick(2000)
  assert.equal(c.gates().length, 1)
})

test('without /heard listening resumes after the timeout and the turn stays unconfirmed', (t) => {
  const c = drainedReply(t)
  t.mock.timers.tick(999)
  assert.equal(c.link.current?.item, 'previous')
  t.mock.timers.tick(1)
  assert.equal(c.link.current?.item, 'mic')
  c.recognize()
  assert.equal(c.gates().length, 1)
  const turn = readSession(c.s.id).turns[0]
  assert.equal(turn.status, 'pending')
  assert.equal(turn.heardAt, undefined)
  const history = JSON.parse(
    c.gates()[0].response!.input[0].content![0].text,
  ).previousConversation
  assert.deepEqual(history, [{ student: 'Could you describe it?' }])
})

test('a question recognised during the wait does not cost the played reply its credit', (t) => {
  const c = drainedReply(t)
  t.mock.timers.tick(50)
  c.recognize()
  // The new question starts at once, and nothing cuts the reply that already played.
  assert.equal(c.link.current?.item, 'mic')
  assert(!c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
  assert.equal(readSession(c.s.id).turns[0].status, 'pending')
  heardVoice(readSession(c.s.id), 'patient', 900)
  assert.equal(readSession(c.s.id).turns[0].status, 'delivered')
  assert.equal(c.link.current?.item, 'mic')
})

test('ending the interview during the wait confirms the reply without starting the queued question', async (t) => {
  const c = drainedReply(t)
  t.mock.timers.tick(100)
  const ended = endVoice(readSession(c.s.id), {
    responseId: 'patient',
    latencyMs: 900,
  })
  // The confirmation arrived with End, and the question the student had begun stays unanswered.
  assert.equal(readSession(c.s.id).turns[0].status, 'delivered')
  assert.equal(c.link.current, undefined)
  c.recognize()
  assert.equal(c.gates().length, 0)
  const registry = globalThis as unknown as {
    patientVoiceLinks: Map<string, Link>
  }
  registry.patientVoiceLinks.delete(c.s.id)
  t.mock.timers.tick(2000)
  const s = await ended
  assert.notEqual(s.endedAt, null)
  assert.equal(c.gates().length, 0)
})
