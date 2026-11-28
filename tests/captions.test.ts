import assert from 'node:assert/strict'
import test from 'node:test'
import {
  captureCaption,
  transcriptRows,
  type Caption,
} from '../src/client/captions'
import type { VisibleTurn } from '../src/shared/session'

const turn: VisibleTurn = {
  id: 'a',
  input: 'voice',
  question: 'How many per day?',
  createdAt: 20,
  deliveredAt: null,
  text: '',
  emotion: 'neutral',
  status: 'pending',
}

test('live captions stay with their input item through duplicates, delayed finals, and failures', () => {
  const captions = new Map<string, Caption>()
  const receive = captureCaption((caption) => captions.set(caption.id, caption))
  const event = (type: string, item_id: string, fields: object = {}) =>
    receive({ type, item_id, ...fields })
  const transcription = 'conversation.item.input_audio_transcription.'
  event('input_audio_buffer.committed', 'a')
  event('input_audio_buffer.committed', 'b')
  event(transcription + 'delta', 'a', { event_id: '1', delta: 'How many ' })
  event(transcription + 'delta', 'a', { event_id: '1', delta: 'How many ' })
  event(transcription + 'delta', 'a', { event_id: '2', delta: 'a day?' })
  event(transcription + 'completed', 'b', {
    transcript: 'Have you tried stopping?',
  })
  const pending = transcriptRows(
    [{ ...turn, inputTranscript: { status: 'pending' } }],
    captions,
  )
  assert.deepEqual(
    pending.map((r) => [r.id, r.question]),
    [
      ['a', 'How many a day?'],
      ['b', 'Have you tried stopping?'],
    ],
  )
  event(transcription + 'completed', 'a', {
    transcript: 'Roughly how many a day?',
  })
  event(transcription + 'delta', 'a', { delta: 'stale' })
  event(transcription + 'failed', 'b')
  const final = transcriptRows(
    [
      {
        ...turn,
        inputTranscript: {
          status: 'completed',
          text: 'Roughly how many a day?',
        },
      },
    ],
    captions,
  )
  assert.deepEqual(
    final.map((r) => r.question),
    ['Roughly how many a day?', 'Have you tried stopping?'],
  )
  event(transcription + 'delta', 'c', { delta: 'misheard partial' })
  event(transcription + 'failed', 'c')
  assert.equal(
    transcriptRows([], captions).at(-1)?.question,
    'Speech transcript unavailable.',
  )
})

test('persisted voice rows distinguish recognized speech, missing captions, and historical interpretations', () => {
  const noCaptions = new Map<string, Caption>()
  const row = (t: VisibleTurn) => transcriptRows([t], noCaptions)[0]
  assert.equal(row(turn).label, 'You · model interpretation')
  assert.equal(
    row({ ...turn, inputTranscript: { status: 'failed' } }).question,
    'Speech transcript unavailable.',
  )
  assert.equal(
    row({ ...turn, inputTranscript: { status: 'pending' } }).question,
    'Transcribing…',
  )
  assert.equal(
    row({
      ...turn,
      inputTranscript: { status: 'completed', text: 'Five or six, roughly?' },
    }).question,
    'Five or six, roughly?',
  )
  assert.equal(row({ ...turn, input: 'typed' }).question, turn.question)
  assert.equal(row({ ...turn, input: 'opening' }).question, undefined)
})

test('a conflicting audio interpretation is available alongside the unaltered final caption', () => {
  const voiceTurn: VisibleTurn = {
    ...turn,
    question: "So you don't work out at all?",
    decisionQuestionSource: 'realtime_audio',
    inputTranscript: { status: 'completed', text: 'So you took water.' },
  }
  const rows = (t: VisibleTurn) => transcriptRows([t], new Map())[0]
  assert.equal(rows(voiceTurn).interpretation, voiceTurn.question)
  assert.equal(rows(voiceTurn).question, voiceTurn.inputTranscript?.text)
  const sameWords = { status: 'completed' as const, text: "Um, SO you don’t work out at all." }
  assert.equal(rows({ ...voiceTurn, inputTranscript: sameWords }).interpretation, undefined)
  assert.equal(rows({ ...voiceTurn, decisionQuestionSource: 'speech_transcript' }).interpretation, undefined)
})

test('a provisional patient line shows only while the latest turn waits for its confirmed reply', () => {
  const rows = (t: VisibleTurn, provisional?: string | null) =>
    transcriptRows([t], new Map(), provisional)[0]
  assert.equal(rows(turn, 'Well, about').provisional, 'Well, about')
  assert.equal(rows(turn).provisional, undefined)
  assert.equal(rows(turn, '').provisional, undefined)
  const delivered: VisibleTurn = {
    ...turn,
    status: 'delivered',
    text: 'About five.',
  }
  assert.equal(rows(delivered, 'Well, about').provisional, undefined)
  assert.equal(rows(delivered, 'Well, about').turn?.text, 'About five.')
  for (const status of ['interrupted', 'unverified'] as const)
    assert.equal(rows({ ...turn, status }, 'Well, about').provisional, undefined)
  const earlier: VisibleTurn = { ...turn, id: 'z', createdAt: 5 }
  const both = transcriptRows([earlier, turn], new Map(), 'Well')
  assert.equal(both[0].provisional, undefined)
  assert.equal(both[1].provisional, 'Well')
})

test('the live patient line stays under the turn being answered when newer rows arrive', () => {
  const answered: VisibleTurn = { ...turn, id: 'q1', createdAt: 10 }
  // A breath the server captured after the question: pending, no words, no question.
  const breath: VisibleTurn = {
    ...turn,
    id: 'noise',
    createdAt: 20,
    question: '',
    inputTranscript: { status: 'pending' },
  }
  const provisionals = (rows: ReturnType<typeof transcriptRows>) =>
    rows.map((row) => [row.id, row.provisional])
  const speech = { text: 'Since Tuesday', turnId: 'q1' }
  assert.deepEqual(
    provisionals(transcriptRows([answered, breath], new Map(), speech)),
    [
      ['q1', 'Since Tuesday'],
      ['noise', undefined],
    ],
  )
  // A caption the browser already shows for speech the server has not stored yet.
  const bargeIn = new Map([
    [
      'next',
      { id: 'next', createdAt: 30, status: 'pending' as const, text: 'And' },
    ],
  ])
  assert.deepEqual(
    provisionals(transcriptRows([answered], bargeIn, speech)),
    [
      ['q1', 'Since Tuesday'],
      ['next', undefined],
    ],
  )
  // Without a turn id the newest turn that has a question and waits for its reply is used.
  assert.deepEqual(
    provisionals(
      transcriptRows([answered, breath], bargeIn, { text: 'Since Tuesday' }),
    ),
    [
      ['q1', 'Since Tuesday'],
      ['noise', undefined],
      ['next', undefined],
    ],
  )
  // The named turn already shows its confirmed reply: nothing is repeated anywhere.
  const done: VisibleTurn = {
    ...answered,
    status: 'delivered',
    text: 'Since Tuesday, I think.',
  }
  assert.deepEqual(
    provisionals(transcriptRows([done, breath], new Map(), speech)),
    [
      ['q1', undefined],
      ['noise', undefined],
    ],
  )
  // The reply plays before the first snapshot has the turn: the browser's own row carries it.
  const own = new Map([
    ['q1', { id: 'q1', createdAt: 10, status: 'completed' as const, text: 'Hi' }],
  ])
  assert.equal(transcriptRows([], own, speech)[0].provisional, 'Since Tuesday')
})
