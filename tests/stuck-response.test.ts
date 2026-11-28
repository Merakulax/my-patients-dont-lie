import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import WebSocket from 'ws'
import { createSession, readSession } from '../src/server/records'
import { handleVoiceEvent } from '../src/server/realtime'

type Sent = {
  type: string
  event_id?: string
  response_id?: string
  item?: { type: string; call_id?: string; output?: string }
  response?: {
    metadata: { key: string; stage: string }
    input?: { type: string; id?: string }[]
  }
}
const valid = {
  question: 'Do you smoke?',
  mode: 'inquiry',
  topics: [{ topic: 'tobacco', specificity: 'direct' }],
}

function call() {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'stuck-'))
  const { s } = createSession('voice')
  const sent: Sent[] = []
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
  const ask = (id: string, text = 'Do you smoke?') =>
    receive({
      type: 'conversation.item.added',
      item: {
        id,
        role: 'user',
        content: [{ type: 'input_text', text }],
      },
    })
  const creates = () => sent.filter((e) => e.type === 'response.create')
  const last = () => creates().at(-1)!
  const created = (response = last(), id = 'r-' + creates().length) =>
    receive({
      type: 'response.created',
      response: {
        id,
        status: 'in_progress',
        metadata: response.response!.metadata,
      },
    })
  const done = (output: object[] = [], response = last(), id = 'r-done') =>
    receive({
      type: 'response.done',
      response: {
        id,
        status: 'completed',
        metadata: response.response!.metadata,
        output,
      },
    })
  const tool = (args: unknown, id = 'tool') => [
    {
      type: 'function_call',
      name: 'answer_patient',
      call_id: id,
      arguments: typeof args === 'string' ? args : JSON.stringify(args),
    },
  ]
  return { s, link, sent, receive, ask, creates, last, created, done, tool }
}

test('a gate response that never completes is cleared and the waiting question starts', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  assert.equal(c.creates().length, 1)
  c.created()
  c.ask('q2', 'Do you drink?')
  assert.equal(c.creates().length, 1)
  assert.equal(c.link.waiting?.item, 'q2')
  t.mock.timers.tick(15_000)
  const cancels = c.sent.filter((e) => e.type === 'response.cancel')
  assert.equal(cancels.at(-1)?.response_id, 'r-1')
  assert.equal(c.creates().length, 2)
  assert.equal(c.last().response!.metadata.stage, 'gate')
  assert.deepEqual(c.last().response!.input!.at(-1), {
    type: 'item_reference',
    id: 'q2',
  })
  assert.equal(c.link.generating?.key, c.link.current?.key)
})

test('a stuck gate with no newer question abandons the turn with a message', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  t.mock.timers.tick(15_000)
  assert.equal(c.link.current, undefined)
  assert.equal(c.link.generating, undefined)
  const message = readSession(c.s.id).voiceError
  assert.match(message ?? '', /^The patient /)
  assert.doesNotMatch(message ?? '', /Thomas/)
})

test('an answer response is given 45 seconds, not 15', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  c.created()
  c.done(c.tool(valid))
  assert.equal(c.last().response!.metadata.stage, 'answer')
  c.created()
  c.ask('q2', 'Do you drink?')
  t.mock.timers.tick(15_000)
  t.mock.timers.tick(29_000)
  assert.equal(c.creates().length, 2)
  assert(c.link.generating)
  t.mock.timers.tick(1_000)
  assert.equal(c.creates().length, 3)
  assert.equal(c.last().response!.metadata.stage, 'gate')
  assert.equal(c.link.current?.item, 'q2')
  assert(c.sent.some((e) => e.type === 'output_audio_buffer.clear'))
})

test('the watchdog does nothing when the response finished in time', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  c.created()
  t.mock.timers.tick(14_000)
  c.done(c.tool(valid))
  const answer = c.last()
  assert.equal(answer.response!.metadata.stage, 'answer')
  const count = c.sent.length
  t.mock.timers.tick(14_000)
  assert.equal(c.link.current?.item, 'q1')
  assert.equal(c.link.generating?.stage, 'answer')
  assert.equal(c.sent.length, count)
  c.created()
  c.done([], answer)
  assert.equal(c.link.generating, undefined)
  t.mock.timers.tick(60_000)
  assert.equal(c.sent.length, count)
  assert.equal(readSession(c.s.id).voiceError, null)
})

test('an error for another event does not abandon a running answer, but its own event does', () => {
  const c = call()
  c.ask('q1')
  c.created()
  c.done(c.tool(valid))
  c.created()
  const job = c.link.current
  assert(job?.response)
  c.receive({
    type: 'error',
    error: { code: 'invalid_value', event_id: 'someone_else' },
  })
  assert.equal(c.link.current, job)
  assert.equal(readSession(c.s.id).voiceError, null)
  c.receive({
    type: 'error',
    error: { code: 'invalid_value', event_id: c.last().event_id },
  })
  assert.equal(c.link.current, undefined)
  assert(readSession(c.s.id).voiceError)
})

test('the gate retry uses its own event id and its error is recognized', () => {
  const c = call()
  c.ask('q1')
  const first = c.last()
  c.created()
  c.done(c.tool('{'))
  const second = c.last()
  assert.equal(c.creates().length, 2)
  assert.notEqual(second.event_id, first.event_id)
  assert.equal(second.event_id, first.event_id + '_2')
  c.receive({
    type: 'error',
    error: { code: 'invalid_value', event_id: second.event_id },
  })
  assert.equal(c.link.current, undefined)
  assert.equal(c.link.generating, undefined)
})

test('a second invalid tool call gets a listen output before the turn is given up', () => {
  const c = call()
  c.receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  c.receive({ type: 'input_audio_buffer.committed', item_id: 'mic' })
  c.receive({
    type: 'conversation.item.input_audio_transcription.failed',
    item_id: 'mic',
  })
  assert.equal(c.link.current?.item, 'mic')
  c.created()
  c.done(c.tool('{', 'call-1'))
  assert.equal(
    JSON.parse(c.sent.findLast((e) => e.item)!.item!.output!).action,
    'retry',
  )
  c.created()
  c.done(c.tool('{', 'call-2'), c.last(), 'r-second')
  const output = c.sent.findLast((e) => e.item?.call_id === 'call-2')
  assert.equal(output?.type, 'conversation.item.create')
  assert.equal(output?.item?.type, 'function_call_output')
  assert.equal(output?.item?.output, JSON.stringify({ action: 'listen' }))
  assert.equal(c.link.current, undefined)
})

test('an error without an event id before the response exists frees the line after a short wait', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  c.receive({ type: 'error', error: { code: 'server_error' } })
  assert.equal(c.link.current?.item, undefined)
  assert(readSession(c.s.id).voiceError)
  // The request may still arrive, so the next question waits, but not for the full watchdog.
  c.ask('q2', 'Do you drink?')
  assert.equal(c.creates().length, 1)
  assert.equal(c.link.waiting?.item, 'q2')
  t.mock.timers.tick(1_999)
  assert.equal(c.creates().length, 1)
  t.mock.timers.tick(1)
  assert.equal(c.creates().length, 2)
  assert.deepEqual(c.last().response!.input!.at(-1), {
    type: 'item_reference',
    id: 'q2',
  })
  assert.equal(c.link.generating?.key, c.link.current?.key)
  assert.equal(readSession(c.s.id).voiceError, null)
})

test('a response that still arrives for the given-up turn is cancelled and the next question starts', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  const first = c.last()
  c.receive({ type: 'error', error: { code: 'server_error' } })
  c.ask('q2', 'Do you drink?')
  c.created(first, 'late')
  assert.equal(
    c.sent.filter((e) => e.type === 'response.cancel').at(-1)?.response_id,
    'late',
  )
  c.receive({
    type: 'response.done',
    response: {
      id: 'late',
      status: 'cancelled',
      metadata: first.response!.metadata,
    },
  })
  assert.equal(c.creates().length, 2)
  assert.equal(c.link.current?.item, 'q2')
  // The short wait belongs to the old request and must not touch the new one.
  t.mock.timers.tick(2_000)
  assert.equal(c.creates().length, 2)
  assert.equal(c.link.generating?.key, c.link.current?.key)
})

test('a response created after its turn was let go is cancelled', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const c = call()
  c.ask('q1')
  const first = c.last()
  c.receive({ type: 'error', error: { code: 'server_error' } })
  t.mock.timers.tick(2_000)
  assert.equal(c.link.generating, undefined)
  c.created(first, 'orphan')
  assert.deepEqual(c.sent.at(-1), {
    type: 'response.cancel',
    response_id: 'orphan',
  })
})
