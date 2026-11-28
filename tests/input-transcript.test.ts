import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addTurn,
  captureInput,
  createSession,
  exportRecord,
  finish,
  markUnansweredCapture,
  readSession,
  save,
  snapshot,
} from '../src/server/records'
import { callSettings } from '../src/server/realtime'

test('voice calls send public interview vocabulary to the English transcriber and manage interruptions locally', (t) => {
  const previous = process.env.OPENAI_TRANSCRIPTION_MODEL
  t.after(() => {
    if (previous === undefined) delete process.env.OPENAI_TRANSCRIPTION_MODEL
    else process.env.OPENAI_TRANSCRIPTION_MODEL = previous
  })
  delete process.env.OPENAI_TRANSCRIPTION_MODEL
  const { transcription, turn_detection } = callSettings().audio.input
  assert.equal(transcription.model, 'gpt-transcribe')
  assert.ok('languages' in transcription)
  assert.deepEqual(transcription.languages, ['en'])
  assert.equal('language' in transcription, false)
  assert.ok(transcription.keywords.includes('chest tightness'))
  assert.ok(transcription.keywords.includes('work out'))
  assert.doesNotMatch(
    JSON.stringify(transcription),
    /angina|penicillin|thirty years/i,
  )
  assert.equal(turn_detection.type, 'semantic_vad')
  assert.equal(turn_detection.create_response, false)
  assert.equal(turn_detection.interrupt_response, false)

  process.env.OPENAI_TRANSCRIPTION_MODEL = 'gpt-4o-transcribe'
  const legacy = callSettings().audio.input.transcription
  assert.equal(legacy.model, 'gpt-4o-transcribe')
  assert.ok('language' in legacy)
  assert.equal(legacy.language, 'en')
  assert.equal('languages' in legacy, false)
  assert.equal('keywords' in legacy, false)
})

test('out-of-order recognition events join the right turn and survive end, reload and export', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-captions-'))
  const { s } = createSession('voice')
  const at = s.startedAt
  captureInput(s, 'a', { status: 'pending' }, at)
  captureInput(s, 'b', { status: 'completed', text: 'Do you drink?' }, at + 1)
  assert.equal(captureInput(s, 'b', { status: 'pending' }), false)
  captureInput(s, 'c', { status: 'pending' }, at + 2)
  addTurn(s, 'a', 'Are you married?', 'voice', at)
  addTurn(s, 'c', 'What was the name?', 'voice', at + 2)
  captureInput(s, 'a', { status: 'failed' })
  captureInput(s, 'a', { status: 'completed', text: 'Are you worried?' })
  assert.equal(captureInput(s, 'a', { status: 'failed' }), false)
  captureInput(s, 'd', { status: 'pending' }, at + 3)
  const live = snapshot(s).turns
  assert.deepEqual(
    live.map((t) => t.id),
    ['a', 'b', 'c', 'd'],
  )
  assert.deepEqual(live[0].inputTranscript, {
    status: 'completed',
    text: 'Are you worried?',
  })
  assert.equal(live[0].question, 'Are you married?')
  save(s)
  const closing = readSession(s.id)
  closing.closingAt = at + 100
  finish(closing)
  const saved = exportRecord(readSession(s.id))
  assert.equal(saved.capturedInputs, undefined)
  assert.equal(saved.turns.length, 4)
  assert.equal(saved.report?.timeline[1].question, 'Do you drink?')
  assert.equal(saved.turns[1].status, 'unanswered')
  assert.deepEqual(saved.turns[1].decision.matches, [])
  assert.equal(saved.turns[2].inputTranscript?.status, 'failed')
  assert.equal(saved.turns[3].inputTranscript?.status, 'failed')
  assert.equal(
    captureInput(closing, 'd', { status: 'completed', text: 'Late' }),
    false,
  )
})

test('an unanswered capture, silent input and interrupted playback have distinct states in the live and frozen record', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-delivery-'))
  const { s } = createSession('voice')
  captureInput(s, 'ack', { status: 'completed', text: 'All right.' })
  assert.equal(markUnansweredCapture(s, 'ack'), true)
  assert.equal(markUnansweredCapture(s, 'ack'), false)
  captureInput(s, 'silent', { status: 'completed', text: ' ' })
  const reply = addTurn(s, 'reply', 'And after that?', 'voice')
  reply.streamStartedAt = Date.now()
  const unconfirmed = addTurn(s, 'drained', 'What next?', 'voice')
  unconfirmed.playbackDrained = true
  assert.deepEqual(
    snapshot(s)
      .turns.filter((t) => t.id === 'ack' || t.id === 'silent')
      .map((t) => t.status),
    ['unanswered', 'no_speech'],
  )
  finish(s)
  const statuses = (items: { id: string; status: string }[]) =>
    Object.fromEntries(items.map((t) => [t.id, t.status]))
  const expected = {
    ack: 'unanswered',
    silent: 'no_speech',
    reply: 'interrupted',
    drained: 'playback_unconfirmed',
  }
  assert.deepEqual(statuses(s.turns), expected)
  for (const t of s.turns.filter((t) => t.id === 'ack' || t.id === 'silent')) {
    assert.equal(t.decision.isQuestion, false)
    assert.deepEqual(t.decision.events, [])
    assert.deepEqual(t.decision.matches, [])
    assert.deepEqual(t.decision.lines, [])
  }
  for (const t of s.turns) t.status = 'interrupted'
  const frozen = JSON.stringify(s)
  assert.deepEqual(statuses(snapshot(s).turns), expected)
  assert.equal(JSON.stringify(s), frozen)
})

test('an empty final neutralizes an unplayed decision but preserves any speech already started or delivered', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(
    join(tmpdir(), 'rounds-blank-final-'),
  )
  const { s } = createSession('voice')
  const question = 'Do you smoke?'
  const intent = {
    question,
    mode: 'inquiry' as const,
    topics: [{ topic: 'tobacco' as const, specificity: 'direct' as const }],
  }
  const planned = addTurn(s, 'planned', question, 'voice', Date.now(), intent)
  assert.equal(planned.decision.isQuestion, true)
  captureInput(s, planned.id, { status: 'completed', text: ' ' })
  assert.equal(planned.ignoredInput, 'empty_transcript')
  assert.equal(planned.question, '')
  assert.equal(planned.status, 'no_speech')
  assert.equal(planned.intent?.question, question)
  assert.equal(planned.decision.isQuestion, false)
  assert.deepEqual(planned.decision.matches, [])
  assert.deepEqual(planned.decision.events, [])
  assert.deepEqual(planned.decision.lines, [])
  assert.equal(planned.decision.rapportAfter, planned.decision.rapportBefore)
  captureInput(s, 'early', { status: 'completed', text: '' })
  const early = addTurn(s, 'early', question, 'voice', Date.now(), intent)
  assert.equal(early.ignoredInput, 'empty_transcript')
  assert.equal(early.status, 'no_speech')
  for (const played of [false, true]) {
    const t = addTurn(
      s,
      'played-' + played,
      question,
      'voice',
      Date.now(),
      intent,
    )
    t.streamStartedAt = Date.now()
    if (played) {
      t.status = 'delivered'
      t.deliveredAt = Date.now()
      t.say = t.decision.say = 'Yes, I smoke.'
    }
    const original = structuredClone(t.decision)
    captureInput(s, t.id, { status: 'completed', text: '' })
    assert.equal(t.ignoredInput, 'empty_transcript')
    assert.equal(t.question, question)
    assert.deepEqual(t.decision, original)
    assert.equal(t.status, played ? 'delivered' : 'pending')
  }
})
