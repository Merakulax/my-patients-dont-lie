import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { createPatient, type HistoryTurn, type Line } from '../src/engine'
import { loadCase } from '../src/engine/case/load'
import {
  decideVoice,
  HELD_BACK_GUIDANCE,
  semanticParameters,
  UNKNOWN_DETAIL_GUIDANCE,
  type SemanticIntent,
} from '../src/engine/disclosure'

const cases = readdirSync('cases')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`cases/${f}`, 'utf8')).case_id as string)

function voice(
  caseId: string,
  question: string,
  topics: SemanticIntent['topics'],
) {
  return decideVoice(createPatient('sleep', caseId), question, [], false, {
    question,
    mode: 'inquiry',
    topics,
  }).release
}

// Turns from a Room 2 voice session where the classifier answered "other" and
// the patient denied facts the case holds.
test('a sleep question the classifier files as other still reaches the night cough', () => {
  const release = voice(
    'gp-002',
    'Good Iman, were you able to sleep at all ?',
    [{ topic: 'other', specificity: 'direct' }],
  )
  assert.deepEqual(
    release.permissions.map((p) => [p.id, p.kind]),
    [['assoc.night', 'revealed']],
  )
  assert.notEqual(release.guidance, UNKNOWN_DETAIL_GUIDANCE)
})

test('a general medical history question the classifier files as other reaches hay fever', () => {
  const release = voice('gp-002', 'hm, do you have a medical history?', [
    { topic: 'other', specificity: 'direct' },
  ])
  assert.deepEqual(
    release.permissions.map((p) => p.id),
    ['pmh.hay_fever'],
  )
})

test('sleep, night and waking questions reach the night symptom in every case that has one', () => {
  const expected: Record<string, string> = {
    'gp-002': 'assoc.night',
  }
  for (const id of cases) {
    const night = loadCase(id).facts.find((f) => f.topic === 'symptoms_at_rest')
    if (night) expected[id] = night.id
  }
  assert.ok(Object.keys(expected).length >= 3)
  for (const [id, fact] of Object.entries(expected))
    for (const question of [
      'Were you able to sleep at all?',
      'Does it wake you up at night?',
      'Has it ever woken you?',
      'How are your nights?',
    ]) {
      const release = voice(id, question, [
        { topic: 'other', specificity: 'direct' },
      ])
      assert.ok(
        release.permissions.some((p) => p.id === fact),
        `${id}: ${question}`,
      )
    }
})

test('the classifier is told which topic holds sleep and medical history', () => {
  const describe = (id: string) =>
    (
      semanticParameters(loadCase(id)).properties.topics as {
        description: string
      }
    ).description
  assert.match(describe('gp-002'), /being woken up are night_cough\b/)
  assert.match(describe('gp-002'), /other conditions is allergic_history\b/)
  assert.match(describe('gp-001'), /being woken up are symptoms_at_rest\b/)
  assert.match(describe('gp-001'), /other conditions is medical_history\b/)
  for (const id of cases) assert.doesNotMatch(describe(id), /are \.|is \./)
})

// Cases whose cues are written as questions; gp-001 and cardio-001 keep short labels.
test('asking any fact by its own cue question never gets the "not that I know of" brief', () => {
  for (const id of cases) {
    const patientCase = loadCase(id)
    if (!patientCase.facts.every((f) => /^[A-Z]/.test(f.cue))) continue
    for (const fact of patientCase.facts) {
      const question = fact.specific_cue ?? `${fact.cue}?`
      const { decision, release } = decideVoice(
        createPatient('sleep', id),
        question,
        [],
        false,
        { question, mode: 'inquiry', topics: [] },
      )
      assert.ok(
        decision.matches.some((m) => m.id === fact.id && m.ask === 'direct'),
        `${id} ${fact.id}: ${question}`,
      )
      assert.notEqual(
        release.guidance,
        UNKNOWN_DETAIL_GUIDANCE,
        `${id} ${fact.id}: ${question}`,
      )
    }
  }
})

test('a subject outside the case keeps the honest "not that I know of" brief', () => {
  for (const id of cases) {
    const release = voice(id, 'Have you ever had a kidney stone?', [
      { topic: 'other', specificity: 'direct' },
    ])
    assert.equal(release.permissions.length, 0, id)
    assert.equal(release.guidance, UNKNOWN_DETAIL_GUIDANCE, id)
  }
})

test('a fact the patient holds back is never denied', () => {
  // Sweating is difficulty 3: with this seed a direct question does not unlock it.
  const question = 'Any sweating or nausea?'
  const { release } = decideVoice(
    createPatient('x', 'gp-001'),
    question,
    [],
    false,
    {
      question,
      mode: 'inquiry',
      topics: [{ topic: 'perspiration', specificity: 'direct' }],
    },
  )
  assert.equal(release.permissions.length, 0)
  assert.equal(release.guidance, HELD_BACK_GUIDANCE)
  assert.doesNotMatch(release.guidance, /not that I know of/i)
})

const other = [{ topic: 'other', specificity: 'direct' }] as const

// A delivered earlier turn, with the lines the patient said and the rapport after it.
function heard(
  caseId: string,
  question: string,
  lines: Line[],
  rapport: number,
): HistoryTurn {
  const { decision, release } = decideVoice(
    createPatient('gate', caseId),
    question,
    [],
    false,
    {
      question,
      mode: 'inquiry',
      topics: [],
    },
  )
  return {
    id: 'earlier',
    question,
    input: 'voice',
    createdAt: 1,
    deliveredAt: 2,
    say: lines.map((l) => l.text).join(' ') || 'Hm.',
    decision: { ...decision, lines, rapportAfter: rapport },
    release: {
      ...release,
      permissions: lines.map((l) => ({ id: l.id, kind: l.kind })),
    },
  } as HistoryTurn
}
const released = (
  caseId: string,
  question: string,
  prior: HistoryTurn[],
  id: string,
) =>
  decideVoice(createPatient('gate', caseId), question, prior, false, {
    question,
    mode: 'inquiry',
    topics: [...other],
  }).release.permissions.filter((p) => p.id === id && p.kind === 'revealed')

test('the cue fallback never opens a gated fact', () => {
  // Review of PR 104: a cue hit used to count as specific and skip the gates.
  for (const caseId of ['gp-001', 'cardio-001-berger']) {
    const warm = heard(caseId, 'What do you do for work?', [], 0.85)
    assert.deepEqual(
      released(
        caseId,
        'Do you have a driving licence?',
        [warm],
        'ice.concern_job',
      ),
      [],
      caseId,
    )
    const smoke = heard(
      caseId,
      'Do you smoke?',
      [
        {
          id: 'soc.smoking',
          kind: 'deflected',
          text: 'I do smoke, yes.',
          volunteered: false,
        },
      ],
      0.85,
    )
    for (const question of ['Tell me more.', 'What do you mean?', 'How often?'])
      assert.deepEqual(
        released(caseId, question, [smoke], 'soc.smoking'),
        [],
        `${caseId}: ${question}`,
      )
  }
  for (const caseId of ['gp-002', 'gp-003', 'gp-004']) {
    const clue = heard(
      caseId,
      'Go on.',
      [
        {
          id: 'ice.worry',
          kind: 'clue',
          text: 'It does play on my mind.',
          volunteered: false,
        },
      ],
      0.85,
    )
    for (const question of ['Tell me more.', 'What do you mean?'])
      assert.deepEqual(
        released(caseId, question, [clue], 'ice.worry'),
        [],
        `${caseId}: ${question}`,
      )
  }
})

test('out-of-case screening questions filed as other still get "not that I know of"', () => {
  const questions: Record<string, string[]> = {
    'gp-001': [
      'Has your weight changed?',
      'Have your bowel habits changed?',
      'Have you done any recent travel?',
      'Do you work night shifts?',
      'Do you have sleep apnea?',
      'Have you had several kidney stones?',
    ],
    'gp-002': [
      'Do you have a headache right now?',
      'Do you have night sweats?',
    ],
    'gp-003': [
      'Do you have trouble falling asleep?',
      'Does it happen between meals?',
    ],
    'gp-004': [
      'Have you felt lightheaded?',
      'Have you noticed any slight numbness?',
      'Who are you living with?',
    ],
  }
  questions['cardio-001-berger'] = questions['gp-001']
  // Sweating is in the gp-001 case, so night sweats are held back, never denied or filed as night pain.
  for (const id of ['gp-001', 'cardio-001-berger']) {
    const release = voice(id, 'Do you have night sweats?', [...other])
    assert.equal(release.guidance, HELD_BACK_GUIDANCE, id)
  }
  for (const [id, list] of Object.entries(questions))
    for (const question of list) {
      const release = voice(id, question, [...other])
      assert.deepEqual(
        release.permissions.map((p) => p.id),
        [],
        `${id}: ${question}`,
      )
      assert.equal(
        release.guidance,
        UNKNOWN_DETAIL_GUIDANCE,
        `${id}: ${question}`,
      )
    }
})

test('cue fallback covers the other half of a compound question and common wordings', () => {
  const both = voice(
    'gp-002',
    'When did this start, and were you able to sleep at all?',
    [
      { topic: 'onset', specificity: 'direct' },
      { topic: 'other', specificity: 'direct' },
    ],
  ).permissions.map((p) => p.id)
  assert.ok(
    both.includes('hpi.onset') && both.includes('assoc.night'),
    String(both),
  )
  for (const [id, question, fact] of [
    ['gp-002', 'How have you slept?', 'assoc.night'],
    ['gp-002', 'Any medical condition?', 'pmh.hay_fever'],
    ['gp-002', 'Do you have a health problem?', 'pmh.hay_fever'],
    ['gp-001', 'Do you wake up with chest pain?', 'rf.rest_pain'],
    ['gp-001', 'Have you woken up with tightness?', 'rf.rest_pain'],
    ['gp-001', 'Have you slept okay?', 'rf.rest_pain'],
    ['cardio-001-berger', 'Has it changed?', 'hpi.course'],
    ['cardio-001-berger', 'How severe is it?', 'hpi.severity'],
    ['gp-003', 'Have you fallen?', 'rf.fall'],
    ['gp-004', 'Does light bother you?', 'assoc.light'],
  ] as const)
    assert.ok(
      voice(id, question, [...other]).permissions.some((p) => p.id === fact),
      `${id}: ${question}`,
    )
})
