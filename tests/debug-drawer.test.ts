import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement, isValidElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Turn } from '../src/components/debug/debug-drawer'
import {
  interviewEnded,
  addEvent,
  audioStats,
  eventLimit,
  type DebugEvent,
  type DebugTurn,
} from '../src/client/use-debug'

const feed = (events: unknown[]) =>
  events.reduce<DebugEvent[]>((list, e, i) => addEvent(list, e, i, i), [])

test('events are listed newest first', () => {
  const list = feed([
    { type: 'response.created', response_id: 'r1' },
    { type: 'output_audio_buffer.started', response_id: 'r1' },
  ])
  assert.deepEqual(
    list.map((e) => e.type),
    ['output_audio_buffer.started', 'response.created'],
  )
  assert.equal(list[1].id, 'r1')
})

test('delta events collapse into one line per item with a counter', () => {
  const list = feed([
    { type: 'response.output_audio_transcript.delta', item_id: 'a' },
    { type: 'response.output_audio_transcript.delta', item_id: 'b' },
    { type: 'response.output_audio_transcript.delta', item_id: 'a' },
    { type: 'response.output_audio_transcript.delta', item_id: 'a' },
    { type: 'response.done', response_id: 'r1' },
  ])
  assert.equal(list.length, 3)
  const a = list.find((e) => e.id === 'a')
  assert.equal(a?.count, 3)
  assert.equal(a?.at, 3)
  assert.equal(list.find((e) => e.id === 'b')?.count, 1)
})

test('the same event type for different items stays separate and non-deltas are not merged', () => {
  const list = feed([
    { type: 'conversation.item.done', item_id: 'a' },
    { type: 'conversation.item.done', item_id: 'a' },
  ])
  assert.equal(list.length, 2)
})

test('the list keeps the last 200 events', () => {
  const list = feed(
    Array.from({ length: 250 }, (_, i) => ({ type: 't', item_id: 'i' + i })),
  )
  assert.equal(list.length, eventLimit)
  assert.equal(list[0].id, 'i249')
  assert.equal(list.at(-1)?.id, 'i50')
})

test('malformed events do not throw', () => {
  const list = feed([null, 'x', {}])
  assert.equal(list.length, 3)
  assert.equal(list[0].type, 'unknown')
})

test('audioStats picks the inbound audio numbers and the active pair rtt', () => {
  const stats = audioStats([
    { id: 'v', type: 'inbound-rtp', kind: 'video', jitter: 9 },
    {
      id: 'in',
      type: 'inbound-rtp',
      kind: 'audio',
      jitter: 0.012,
      packetsLost: 3,
      concealedSamples: 480,
      concealmentEvents: 2,
      jitterBufferDelay: 12,
      jitterBufferEmittedCount: 100,
    },
    { id: 't', type: 'transport', selectedCandidatePairId: 'p2' },
    { id: 'p1', type: 'candidate-pair', currentRoundTripTime: 0.5 },
    { id: 'p2', type: 'candidate-pair', currentRoundTripTime: 0.041 },
  ])
  assert.deepEqual(stats, {
    jitterMs: 12,
    packetsLost: 3,
    concealedSamples: 480,
    concealmentEvents: 2,
    jitterBufferMs: 120,
    rttMs: 41,
  })
})

test('audioStats falls back to the nominated pair and tolerates missing data', () => {
  const stats = audioStats([
    {
      id: 'p',
      type: 'candidate-pair',
      state: 'succeeded',
      nominated: true,
      currentRoundTripTime: 0.02,
    },
    {
      id: 'in',
      type: 'inbound-rtp',
      kind: 'audio',
      jitterBufferEmittedCount: 0,
    },
  ])
  assert.equal(stats.rttMs, 20)
  assert.equal(stats.jitterBufferMs, null)
  assert.equal(stats.jitterMs, null)
  assert.deepEqual(Object.values(audioStats([])), [
    null,
    null,
    null,
    null,
    null,
    null,
  ])
})

const turn = (over: Partial<DebugTurn>): DebugTurn => ({
  id: 't1',
  input: 'text',
  status: 'done',
  question: 'Any allergies?',
  inputTranscript: null,
  intent: null,
  emotion: 'calm',
  rapportBefore: 0,
  rapportAfter: 0,
  events: [],
  matches: [],
  permissions: [],
  timings: {
    gateMs: null,
    speakMs: null,
    latencyMs: null,
    speechEnd: null,
    heard: null,
    delivered: null,
  },
  ...over,
})

test('a fact released as revealed and as clue under one id gets distinct keys', () => {
  const tree = Turn({
    n: 1,
    t: turn({
      permissions: [
        { id: 'fam.father_mi', kind: 'revealed', meaning: 'a' },
        { id: 'fam.father_mi', kind: 'clue', meaning: 'b' },
      ],
    }),
  })
  const keys: string[] = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!isValidElement(node)) return
    const el = node as ReactElement<{ children?: unknown; className?: string }>
    if (el.key !== null && String(el.props.className ?? '') !== '')
      keys.push(String(el.key))
    walk(el.props.children)
  }
  walk(tree)
  const perm = keys.filter((k) => k.includes('fam.father_mi'))
  assert.equal(perm.length, 2)
  assert.equal(new Set(perm).size, 2)
})

test('a turn with an empty transcript shows the question, then the fallback', () => {
  const show = (t: Partial<DebugTurn>) =>
    renderToStaticMarkup(createElement(Turn, { n: 1, t: turn(t) }))
  assert.match(show({ inputTranscript: '' }), /Any allergies\?/)
  assert.match(show({ inputTranscript: '', question: '' }), /\(no question\)/)
  assert.match(show({ inputTranscript: 'heard this' }), /heard this/)
})

test('live polling stops once the interview has ended', () => {
  assert.equal(interviewEnded('active', null), false)
  assert.equal(interviewEnded('ending', null), false)
  assert.equal(interviewEnded('ended', null), true)
  assert.equal(interviewEnded('active', 1700000000000), true)
  assert.equal(interviewEnded('idle', undefined), false)
})
