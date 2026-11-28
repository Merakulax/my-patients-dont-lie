import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createPatient, decide } from '../src/engine'
import type { Release } from '../src/engine/disclosure'
import { evaluate } from '../src/scoring'
import {
  addTurn,
  confirm,
  createSession,
  finish,
  readSession,
  save,
} from '../src/server/records'
import {
  auditCriteria,
  auditSpeech,
  checkedEvidence,
} from '../src/server/speech-audit'
import { reviewTurn } from '../src/server/turn-review'
import { speakerRelease, spokenResponse } from '../src/server/voice-prompts'

const id = 'allergy.penicillin'
const release: Release = {
  action: 'respond',
  emotion: 'neutral',
  guidance: 'Answer briefly.',
  permissions: [
    {
      id,
      kind: 'revealed',
      meaning: 'Penicillin allergy with childhood rash.',
      volunteered: true,
    },
  ],
}
const parts = auditCriteria(release)
const transcript = 'Penicillin is the one. As a kid I came out in a rash.'
const evidence = [
  { criterion: 0, quote: 'Penicillin is the one.' },
  { criterion: 1, quote: 'As a kid I came out in a rash.' },
]
const checked = (rows = evidence, deviations: string[] = []) =>
  checkedEvidence(parts, transcript, { evidence: rows, deviations }, 'fixture')

test('coffee and exercise passages from the interview earn only the lifestyle evidence they express', () => {
  const id = 'soc.lifestyle'
  const criteria = (
    meaning: string,
    kind: 'revealed' | 'restated' = 'revealed',
  ) =>
    auditCriteria({
      ...release,
      permissions: [{ id, kind, meaning, volunteered: false }],
    })
  const full = criteria('Fast food on shifts, no regular exercise')
  const assess = (question: string, words: string, entries = full) =>
    checkedEvidence(
      entries,
      words,
      {
        evidence: entries.map((_, criterion) => ({ criterion, quote: words })),
        deviations: [],
      },
      'fixture',
      question,
    )
  const coffee = assess(
    "Yeah, that's fine. Do you drink coffee in the morning?",
    'I don’t have a clear pattern I can point to for coffee in the morning. It’s not something I’d describe as a regular routine.',
  )
  assert.deepEqual(coffee.audit.supported, [])
  assert.deepEqual(coffee.lines, [])
  const exercise = assess(
    "I say, so you don't work out at all.",
    'No, I don’t really work out. I don’t have a regular exercise routine.',
  )
  assert.deepEqual(
    exercise.audit.supported.map((v) => v.part),
    [1],
  )
  assert.deepEqual(exercise.lines, [])
  const exchanges: [string, string, number[]][] = [
    ['Do you exercise regularly?', 'Not really.', [1]],
    ['What do you eat on a shift?', 'Usually takeaway.', [0]],
    ['Is fast food your usual lunch at work?', 'Yes.', [0]],
    ['Do you exercise regularly?', 'Yes.', []],
    ['Is fast food your usual lunch at work?', 'No.', []],
    ['How active are you?', 'I work out every morning.', []],
    ['What do you eat at work?', 'I never eat fast food on my shifts.', []],
  ]
  for (const [question, answer, expected] of exchanges) {
    const result = assess(question, answer)
    assert.deepEqual(result.audit.supported.map((v) => v.part), expected, answer)
  }
  assert.deepEqual(
    criteria('No regular exercise.', 'restated').map((v) => v.part),
    [1],
  )
  const narrow = assess(
    'Do you exercise regularly?',
    'Not really.',
    criteria('No regular exercise.'),
  )
  assert.deepEqual(narrow.audit.supported.map((v) => v.part), [1])
  assert.deepEqual(narrow.lines, [])
})

test('review requires grounded quotes for authorized facets and excludes the entire flagged response', () => {
  assert.deepEqual(
    parts.map((p) => p.part),
    [0, 1],
  )
  assert.equal(checked(evidence.slice(0, 1)).lines.length, 0)
  assert.deepEqual(checked().lines, [
    { id, kind: 'revealed', text: transcript, volunteered: true },
  ])
  assert.throws(() => checked([{ criterion: 2, quote: transcript }]))
  assert.throws(() => checked([{ criterion: 0, quote: 'A made-up quote' }]))
  assert.throws(() => checked([], ['absent quote']))
  const flagged = checked(evidence, [evidence[1].quote])
  assert.equal(flagged.audit.supported.length, 0)
  assert.equal(flagged.lines.length, 0)
  const narrow = auditCriteria({
    ...release,
    permissions: [
      {
        id: 'soc.smoking',
        kind: 'restated',
        meaning: 'Smokes cigarettes.',
        volunteered: false,
      },
    ],
  })
  assert.deepEqual(
    narrow.map((p) => p.meaning),
    ['Smokes cigarettes.'],
  )
  assert.deepEqual(
    checkedEvidence(
      narrow,
      'I smoke.',
      { evidence: [{ criterion: 0, quote: 'I smoke.' }], deviations: [] },
      'fixture',
    ).audit.supported,
    [],
  )
})

test('volunteered findings retain their follow-up rubric and flagged turns never add disclosure', () => {
  const result = checked()
  const decision = {
    ...decide(createPatient('v'), '', [], true),
    say: '',
    lines: result.lines,
  }
  const opening = {
    id: 'opening',
    input: 'opening' as const,
    createdAt: 1,
    deliveredAt: 2,
    say: transcript,
    question: '',
    decision,
    audit: result.audit,
    release,
  }
  const finding = (items: Parameters<typeof evaluate>[0]) =>
    evaluate(items, 0, 10).facts.find((f) => f.id === id)!
  assert.equal(finding([opening]).status, 'volunteered_not_followed')
  const followup = {
    ...opening,
    id: 'question',
    input: 'voice' as const,
    createdAt: 3,
    deliveredAt: 4,
    question: 'Which medicine?',
    decision: {
      ...decision,
      matches: [
        {
          id,
          ask: 'specific' as const,
          unlocked: true,
          attempt: 1,
          roll: 0,
          probability: 1,
        },
      ],
    },
  }
  assert.equal(finding([opening, followup]).status, 'volunteered_followed_up')
  assert.equal(
    finding([
      { ...opening, audit: { ...opening.audit, deviations: ['As a kid'] } },
    ]).disclosureFraction,
    0,
  )
})

test('speaker receives only public conversation and release meanings, and late reviews respect the frozen report', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'patient-audit-'))
  const prior = process.env.SESSION_DATA_DIR
  process.env.SESSION_DATA_DIR = dir
  t.after(() => {
    if (prior === undefined) delete process.env.SESSION_DATA_DIR
    else process.env.SESSION_DATA_DIR = prior
    rmSync(dir, { recursive: true, force: true })
  })
  const { s } = createSession('voice')
  const turn = addTurn(s, 'current', 'Do you smoke?', 'voice')
  turn.release = {
    ...release,
    permissions: [
      {
        id: 'soc.smoking',
        kind: 'deflected',
        meaning: 'Acknowledges smoking.',
        volunteered: false,
      },
    ],
  }
  turn.decision.say = 'PRIVATE SCRIPT'
  turn.say = turn.outputTranscript = 'I smoke.'
  const prompt = spokenResponse(s, turn)
  const data = JSON.parse(prompt.input[0].content[0].text)
  assert.deepEqual(data, {
    previousConversation: [],
    clinician: 'Do you smoke?',
    privatePatientBrief: {
      action: 'respond',
      disposition: 'neutral',
      guidance: 'Answer briefly.',
      allowed: ['Acknowledges smoking.'],
    },
  })
  assert.doesNotMatch(
    JSON.stringify(prompt),
    /PRIVATE SCRIPT|soc\.smoking|twenty|thirty/i,
  )
  assert.deepEqual(speakerRelease({ ...release, action: 'listen' }), {
    action: 'listen',
  })
  confirm(s, turn)
  save(s)
  await reviewTurn(s.id, turn, async () => {
    throw new Error('offline')
  })
  const latest = readSession(s.id)
  assert.equal(latest.turns[0].audit?.status, 'unavailable')
  let resolveReview: (value: ReturnType<typeof checked>) => void = () =>
    assert.fail('review did not start')
  const pending = reviewTurn(
    s.id,
    latest.turns[0],
    () =>
      new Promise((resolve) => {
        resolveReview = resolve
      }),
  )
  finish(latest)
  resolveReview(checked())
  await pending
  assert.deepEqual(readSession(s.id).report, latest.report)
  assert.equal(readSession(s.id).turns[0].audit?.status, 'unavailable')
})

test('smoking quantity and duration cite the turns that actually supply each measurement', () => {
  const tobacco = 'soc.smoking'
  function criteria(kind: 'revealed' | 'restated', meaning: string) {
    return auditCriteria({
      ...release,
      permissions: [{ id: tobacco, kind, meaning, volunteered: false }],
    })
  }
  const full = criteria(
    'revealed',
    '20 cigarettes/day for 30 years (30 pack-years)',
  )
  function both(words: string) {
    return checkedEvidence(
      full,
      words,
      {
        evidence: [
          { criterion: 0, quote: words },
          { criterion: 1, quote: words },
        ],
        deviations: [],
      },
      'fixture',
    )
  }
  const daily =
    'I usually smoke about 20 cigarettes a day, and it’s been like that for decades.'
  const result = both(daily)
  assert.deepEqual(result.audit.supported, [
    { id: tobacco, part: 0, quote: daily },
  ])
  assert.deepEqual(result.lines, [])
  assert.deepEqual(
    both('A few cigarettes most days. It’s been many years.').audit.supported,
    [],
  )
  const years = 'About thirty years.'
  const next = checkedEvidence(
    criteria('restated', 'Has smoked for thirty years.'),
    years,
    { evidence: [{ criterion: 0, quote: years }], deviations: [] },
    'fixture',
  )
  assert.deepEqual(next.audit.supported, [
    { id: tobacco, part: 1, quote: years },
  ])
  assert.equal(next.lines[0].kind, 'restated')
  const decision = decide(createPatient('case'), 'Do you smoke?', [], false)
  const turns = [result, next].map((review, i) => ({
    id: String(i + 1),
    input: 'voice' as const,
    say: [daily, years][i],
    question: ['Are you a regular smoker?', 'For how many years?'][i],
    decision: { ...decision, lines: review.lines },
    audit: review.audit,
    createdAt: i + 1,
    deliveredAt: i + 1,
  }))
  const finding = evaluate(turns, 0, 10).facts.find((f) => f.id === tobacco)!
  assert.deepEqual(
    finding.sources?.map((c) => [c.turnId, c.quote]),
    [
      ['1', daily],
      ['2', years],
    ],
  )
  assert.equal(
    evaluate(turns.slice(0, 1), 0, 10).facts.find((f) => f.id === tobacco)
      ?.disclosureFraction,
    0.5,
  )
  assert.deepEqual(
    both('A pack a day for three decades.').audit.supported.map((c) => c.part),
    [0, 1],
  )
  assert.deepEqual(both('I smoked for twenty years.').audit.supported, [])
  const confirm = (question: string) =>
    checkedEvidence(
      full,
      'Yes.',
      { evidence: [{ criterion: 0, quote: 'Yes.' }], deviations: [] },
      'fixture',
      question,
    ).audit.supported
  assert.deepEqual(
    confirm('Do you smoke about a pack a day?').map((c) => c.part),
    [0],
  )
  assert.deepEqual(confirm('Do you smoke less than a pack a day?'), [])
})

test('the private reviewer can compare a proposed response against the hidden episodic course', async (t) => {
  const history = 'I have had this same pressure without a break since Tuesday.'
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      const input = JSON.parse(body.input)
      assert.ok(
        input.privateCaseHistory.some((s: string) =>
          s.includes('Episodes last 2-5 minutes'),
        ),
      )
      assert.deepEqual(input.allowed, ['Central chest tightness'])
      assert.equal(input.patientPassages[0].text, history)
      return Response.json({
        status: 'completed',
        output: [
          {
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({
                  evidence: [],
                  deviations: [{ first: 0, last: 0 }],
                }),
              },
            ],
          },
        ],
      })
    },
  )
  const result = await auditSpeech(
    {
      ...release,
      permissions: [
        {
          id: 'cc.chest_tightness',
          kind: 'revealed',
          meaning: 'Central chest tightness',
          volunteered: false,
        },
      ],
    },
    'What brings you in?',
    history,
    [],
    'fixture',
  )
  assert.deepEqual(result.audit.deviations, [history])
  assert.deepEqual(result.lines, [])
})
