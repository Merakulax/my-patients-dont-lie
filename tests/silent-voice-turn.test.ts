import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import WebSocket from 'ws'
import {
  addTurn,
  captureInput,
  createSession,
  finish,
  readSession,
  save,
  snapshot,
} from '../src/server/records'
import { handleVoiceEvent, heardVoice } from '../src/server/realtime'

function call() {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'silent-input-'))
  const { s } = createSession('voice')
  const sent: {
    type: string
    response?: {
      metadata: { key: string; stage: string }
      input: { type: string; id?: string; content?: { text: string }[] }[]
    }
  }[] = []
  const link: Parameters<typeof handleVoiceEvent>[1] = {
    sessionId: s.id,
    call: 'test',
    started: true,
    ready: Promise.resolve(),
    seen: new Set(),
    socket: {
      readyState: WebSocket.OPEN,
      send: (msg: string) => sent.push(JSON.parse(msg)),
    } as unknown as WebSocket,
    ttl: setTimeout(() => {}, 1).unref(),
  }
  const receive = (event: Parameters<typeof handleVoiceEvent>[2]) =>
    handleVoiceEvent(s.id, link, event)
  const empty = {
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'mic',
    transcript: '  ',
  }
  const commit = { type: 'input_audio_buffer.committed', item_id: 'mic' }
  function completeGate(args: object) {
    const gate = sent.findLast((e) => e.type === 'response.create')!.response!
    assert.equal(gate.metadata.stage, 'gate')
    receive({
      type: 'response.done',
      response: {
        id: 'gate-response',
        metadata: gate.metadata,
        status: 'completed',
        output: [{
          type: 'function_call',
          name: 'answer_patient',
          call_id: 'tool',
          arguments: JSON.stringify(args),
        }],
      },
    })
  }
  function end() {
    const session = readSession(s.id)
    finish(session)
    return { session, view: snapshot(session) }
  }
  return { s, link, sent, receive, empty, commit, completeGate, end }
}

function speakingCall() {
  const c = call()
  const t = addTurn(c.s, 'previous', 'Could you describe it?', 'typed')
  t.responseId = 'patient'
  t.streamStartedAt = Date.now()
  t.outputTranscript = 'It feels tight.'
  save(c.s)
  c.link.current = {
    key: 'prior',
    item: t.id,
    input: 'typed',
    stage: 'answer',
    at: Date.now(),
    response: 'patient',
    done: true,
  }
  return c
}

test('a completed empty microphone capture during playback leaves the original answer audible and creditable', () => {
  for (const captionFirst of [true, false]) {
    const c = speakingCall()
    c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
    c.receive({ type: 'input_audio_buffer.speech_stopped', item_id: 'mic' })
    c.receive(captionFirst ? c.empty : c.commit)
    c.receive(captionFirst ? c.commit : c.empty)
    assert(!c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
    c.receive({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
    heardVoice(readSession(c.s.id), 'patient', 1400)
    const { view } = c.end()
    assert.deepEqual(
      view.turns.map((t) => t.status),
      ['delivered', 'no_speech'],
    )
    assert.equal(view.turns[0].text, 'It feels tight.')
  }
})

test('recognizable speech interrupts playback once, before or after commit; a late superseded caption cannot interrupt again', () => {
  for (const captionFirst of [true, false]) {
    const c = speakingCall()
    c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'earlier' })
    c.receive({ ...c.commit, item_id: 'earlier' })
    c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
    if (!captionFirst) c.receive(c.commit)
    assert.equal(c.link.current?.item, 'previous')
    const partial = {
      type: 'conversation.item.input_audio_transcription.delta',
      item_id: 'mic',
      delta: 'Wait',
    }
    c.receive({ ...partial, delta: '...' })
    assert.equal(c.link.current?.item, 'previous')
    c.receive(partial)
    assert(c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
    if (captionFirst) c.receive(c.commit)
    c.receive({ ...c.empty, transcript: 'Wait, where?' })
    c.receive({ ...c.empty, transcript: 'Older question', item_id: 'earlier' })
    assert.equal(c.link.current?.item, 'mic')
    assert.equal(
      c.sent.filter((e) => e.type === 'output_audio_buffer.clear').length,
      1,
    )
    assert.equal(readSession(c.s.id).turns[0].status, 'interrupted')
  }
})

test('a retracted one-word guess leaves playback intact, and a developing question can interrupt before its final caption', () => {
  const c = speakingCall()
  const partial = (item_id: string, delta: string) =>
    c.receive({ type: 'conversation.item.input_audio_transcription.delta', item_id, delta })
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  c.receive(c.commit)
  partial('mic', 'The')
  c.receive(c.empty)
  assert.equal(c.link.current?.item, 'previous')
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'question' })
  partial('question', 'How')
  partial('question', ' ')
  partial('question', 'long')
  assert.equal(
    c.sent.filter((event) => event.type === 'output_audio_buffer.clear').length,
    1,
  )
})

test('a final one-word question can interrupt on its own', () => {
  const c = speakingCall()
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  c.receive({ ...c.empty, transcript: 'Why?' })
  assert(c.sent.some((event) => event.type === 'output_audio_buffer.clear'))
})

test('a final one-word acknowledgement or fragment leaves the answer playing', () => {
  for (const transcript of ['One.', 'Yeah.', 'okay']) {
    const c = speakingCall()
    c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
    c.receive(c.commit)
    c.receive({ ...c.empty, transcript })
    assert.equal(c.link.current?.item, 'previous', transcript)
    assert(!c.sent.some((event) => event.type === 'output_audio_buffer.clear'))
    c.receive({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
    assert.notEqual(c.link.current?.item, 'mic', transcript)
  }
})

test('a final explicit interruption word stops the answer', () => {
  const c = speakingCall()
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  c.receive({ ...c.empty, transcript: 'Sorry.' })
  assert(c.sent.some((event) => event.type === 'output_audio_buffer.clear'))
})

test('a failed recognition can use committed audio, and a newer typed interruption takes priority', () => {
  for (const typed of [false, true]) {
    const c = speakingCall()
    c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
    c.receive(c.commit)
    if (typed) {
      c.receive({
        type: 'conversation.item.added',
        item: {
          id: 'typed',
          role: 'user',
          content: [{ type: 'input_text', text: 'Do you smoke?' }],
        },
      })
    }
    c.receive({
      type: 'conversation.item.input_audio_transcription.failed',
      item_id: 'mic',
    })
    assert.equal(c.link.current?.item, typed ? 'typed' : 'previous')
    if (!typed) {
      assert(!c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
      c.receive({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
      assert.equal(c.link.current?.item, 'mic')
    }
    assert.equal(c.sent.filter((e) => e.type === 'response.create').length, 1)
  }
})

test('a slow caption can use the audio fallback once the preceding reply drains naturally', () => {
  const c = speakingCall()
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  c.receive(c.commit)
  assert.equal(c.link.current?.item, 'previous')
  c.receive({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
  assert.equal(c.link.current?.item, 'mic')
  assert(!c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
  c.receive(c.empty)
})

test('Thomas hears the microphone independently of the caption, including on a retried tool call', () => {
  const c = call()
  const caption = 'You mentioned the practice on this test. Could you describe it?'
  const heard = 'You mentioned the tightness in your chest. Could you describe it?'
  c.receive({ ...c.empty, transcript: caption })
  c.receive(c.commit)
  function respond(args: object) {
    const gate = c.sent.filter((e) => e.type === 'response.create').at(-1)!.response!
    assert.equal(gate.metadata.stage, 'gate')
    assert.deepEqual(gate.input.at(-1), { type: 'item_reference', id: 'mic' })
    assert.doesNotMatch(JSON.stringify(gate.input), /practice on this test/)
    c.completeGate(args)
  }
  respond({ question: 'Could you describe the clinic?' })
  respond({ question: heard, mode: 'inquiry', topics: [{ topic: 'quality', specificity: 'direct' }] })
  const s = readSession(c.s.id)
  const turn = s.turns[0]
  assert.equal(turn.question, heard)
  assert.equal(turn.decisionQuestionSource, 'realtime_audio')
  assert.equal(snapshot(s).turns[0].inputTranscript?.text, caption)
  assert.deepEqual(turn.release?.permissions.map((p) => p.id), ['hpi.character'])
  const speaker = c.sent.at(-1)?.response!
  assert.equal(JSON.parse(speaker.input[0].content![0].text).clinician, heard)
})

test('after two unusable audio interpretations a caption can prompt clarification without releasing case facts', () => {
  const c = call()
  const caption = 'Do you smoke?'
  c.receive({ ...c.empty, transcript: caption })
  c.receive(c.commit)
  c.completeGate({})
  c.completeGate({})
  const turn = readSession(c.s.id).turns[0]
  assert.equal(turn.intentSource, 'local_fallback')
  assert.equal(turn.decisionQuestionSource, 'speech_transcript')
  assert.equal(turn.question, caption)
  assert.equal(turn.intent?.mode, 'clarify')
  assert.deepEqual(turn.release?.permissions, [])
  assert(turn.decision.matches.every((match) => match.ask === 'none'))
})

test('the original submitted text stays authoritative for a typed voice-session question', () => {
  const c = call()
  const typed = 'Would you mind if I asked whether you smoke at all?'
  c.receive({
    type: 'conversation.item.added',
    item: {
      id: 'typed',
      role: 'user',
      content: [{ type: 'input_text', text: typed }],
    },
  })
  c.completeGate({
    question: 'Do you smoke?',
    mode: 'inquiry',
    topics: [{ topic: 'tobacco', specificity: 'direct' }],
  })
  const turn = readSession(c.s.id).turns[0]
  assert.equal(turn.question, typed)
  assert.equal(turn.decisionQuestionSource, undefined)
})

test('an interrupted correction stays available to a follow-up with no invented patient reply', () => {
  const c = call()
  const correction = 'No, I said you mentioned the tightness on your chest earlier. Could you describe it?'
  const earlier = addTurn(c.s, 'earlier', correction, 'voice')
  earlier.status = 'interrupted'
  earlier.outputTranscript = 'Only part of the reply was played.'
  captureInput(c.s, 'orphan', { status: 'completed', text: 'I mean the chest tightness.' })
  c.s.capturedInputs![0].unanswered = true
  save(c.s)
  c.receive({ ...c.empty, transcript: 'Go on.' })
  c.receive(c.commit)
  const gate = c.sent[0].response!
  const history = JSON.parse(gate.input[0].content![0].text).previousConversation
  assert.deepEqual(history, [
    { student: correction }, { studentCaption: 'I mean the chest tightness.' },
  ])
})

test('an empty audio item never invokes the patient after recognition, in either event order', () => {
  for (const first of ['commit', 'caption']) {
    const c = call()
    c.receive(first === 'commit' ? c.commit : c.empty)
    c.receive(first === 'commit' ? c.empty : c.commit)
    assert.equal(
      c.sent.some((e) => e.type === 'response.create'),
      false,
    )
    const { session, view } = c.end()
    assert.equal(view.turns[0].status, 'no_speech')
    assert.equal(session.report?.metrics.questions, 0)
    assert.equal(view.turns[0].question, '')
  }
})

test('a late blank cannot turn an inferred repeat into student inquiry evidence', () => {
  const c = call()
  // Exercise the audio fallback immediately, as after the bounded wait for a delayed caption.
  captureInput(c.s, 'mic', { status: 'failed' })
  save(c.s)
  c.receive(c.commit)
  const metadata = c.sent.find((e) => e.type === 'response.create')!.response!
    .metadata
  c.receive({
    type: 'response.created',
    response: { id: 'gate', status: 'in_progress', metadata },
  })
  c.receive({
    type: 'response.done',
    response: {
      id: 'gate',
      metadata,
      status: 'completed',
      output: [
        {
          type: 'function_call',
          name: 'answer_patient',
          call_id: 'case',
          arguments: JSON.stringify({
            question: 'What do you expect us can do for you today?',
            mode: 'inquiry',
            topics: [{ topic: 'goals', specificity: 'direct' }],
          }),
        },
      ],
    },
  })
  assert.equal(readSession(c.s.id).turns[0].decision.isQuestion, true)
  c.receive(c.empty)
  const { session, view } = c.end()
  assert.equal(session.report?.metrics.questions, 0)
  assert.equal(view.turns[0].status, 'no_speech')
  assert.deepEqual(session.turns[0].decision.matches, [])
  assert.equal(
    session.report?.facts.find((f) => f.id === 'ice.expectation')?.credit,
    0,
  )
})

test('a blank cancels the matching gate without discarding a later real student question', () => {
  const c = call()
  captureInput(c.s, 'mic', { status: 'failed' })
  save(c.s)
  c.receive(c.commit)
  const meta = c.sent[0].response!.metadata
  c.receive({
    type: 'response.created',
    response: { id: 'active', status: 'in_progress', metadata: meta },
  })
  c.receive(c.empty)
  assert(c.sent.some((e) => e.type === 'response.cancel'))
  c.receive({
    type: 'conversation.item.added',
    item: {
      id: 'next',
      role: 'user',
      content: [{ type: 'input_text', text: 'Do you smoke?' }],
    },
  })
  c.receive({
    type: 'response.done',
    response: { id: 'active', metadata: meta, status: 'cancelled' },
  })
  assert.equal(c.link.current?.item, 'next')
  assert.equal(c.sent.filter((e) => e.type === 'response.create').length, 2)
})
