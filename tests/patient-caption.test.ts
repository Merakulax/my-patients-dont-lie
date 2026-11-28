import assert from 'node:assert/strict'
import test from 'node:test'
import {
  reduceCaption,
  visibleCaption,
  type PatientCaption,
} from '../src/client/patient-caption'

const delta = (response_id: string, d: string) => ({
  type: 'response.output_audio_transcript.delta',
  response_id,
  delta: d,
})
const started = (response_id: string) => ({
  type: 'output_audio_buffer.started',
  response_id,
})
const cleared = (response_id: string) => ({
  type: 'output_audio_buffer.cleared',
  response_id,
})

test('a caption starts with the audio and grows with each delta', () => {
  let s: PatientCaption = reduceCaption(null, started('r1'), 1000)
  assert.deepEqual(s, { responseId: 'r1', text: '', startedAt: 1000 })
  s = reduceCaption(s, delta('r1', 'Well, '), 1100)
  s = reduceCaption(s, delta('r1', 'about five.'), 1200)
  assert.equal(s?.text, 'Well, about five.')
  assert.equal(s?.startedAt, 1000)
})

test('text that arrives before the audio is kept and shown only from the start', () => {
  let s: PatientCaption = reduceCaption(null, delta('r1', 'Hello there'), 500)
  assert.equal(visibleCaption(s, 5000), '')
  s = reduceCaption(s, started('r1'), 2000)
  assert.equal(s?.text, 'Hello there')
  assert.equal(visibleCaption(s, 2000), '')
  assert.equal(visibleCaption(s, 3000), 'Hello there')
})

test('reveal runs at 16 characters per second and ends on a word boundary', () => {
  const s: PatientCaption = {
    responseId: 'r1',
    text: 'I have had this pain for about three weeks now',
    startedAt: 0,
  }
  assert.equal(visibleCaption(s, 0), '')
  // 16 characters at one second: "I have had this " ends exactly on a boundary
  assert.equal(visibleCaption(s, 1000), 'I have had this')
  // 19 characters would cut "pain" at "pai"
  assert.equal(visibleCaption(s, 1200), 'I have had this')
  assert.equal(visibleCaption(s, 1250), 'I have had this pain')
  assert.equal(visibleCaption(s, 60000), s?.text)
  assert.equal(visibleCaption({ ...s!, text: 'Unbelievably' }, 500), '')
  assert.equal(visibleCaption(null, 1000), '')
})

test('an interruption clears the caption, a stale clear does not', () => {
  const s = reduceCaption(null, started('r2'), 0)
  assert.equal(reduceCaption(s, cleared('r1'), 10), s)
  assert.equal(reduceCaption(s, cleared('r2'), 10), null)
})

test('a new response replaces the old one', () => {
  let s: PatientCaption = reduceCaption(null, started('r1'), 0)
  s = reduceCaption(s, delta('r1', 'Old words'), 10)
  const created = { type: 'response.created', response: { id: 'r1b' } }
  assert.equal(reduceCaption(s, created, 4000), null)
  s = reduceCaption(s, started('r2'), 5000)
  assert.deepEqual(s, { responseId: 'r2', text: '', startedAt: 5000 })
  s = reduceCaption(s, delta('r1', 'late'), 5100)
  s = reduceCaption(null, delta('r3', 'queued'), 6000)
  s = reduceCaption(s, started('r4'), 7000)
  assert.equal(s?.responseId, 'r4')
  assert.equal(s?.text, '')
})

test('a tool-only response produces no caption', () => {
  let s: PatientCaption = null
  for (const type of [
    'response.created',
    'response.function_call_arguments.done',
    'response.done',
  ])
    s = reduceCaption(s, { type, response_id: 'gate' }, 0)
  assert.equal(s, null)
  assert.equal(visibleCaption(s, 10000), '')
  s = reduceCaption(s, { type: 'response.output_audio_transcript.delta' }, 0)
  assert.equal(s, null)
})
