import assert from 'node:assert/strict'
import test from 'node:test'
import { loadCase } from '../src/engine'
import { evaluate, quickScope } from '../src/scoring'
import type { Grade } from '../src/shared/session'
import {
  SKILLS,
  applySession,
  baseModel,
  learningRate,
  levelName,
  skillEvidence,
} from '../src/student/model'

type Fact = Grade['facts'][number]

function fact(
  category: string,
  weight: number,
  credit: number,
  truth = `${category} finding`,
  status = credit === 1 ? 'found' : 'missed',
): Fact {
  return {
    category,
    weight,
    credit,
    points: weight * credit,
    truth,
    status,
    label: 'Deflection accepted',
  } as unknown as Fact
}

function report(overrides: Partial<Grade> = {}): Grade {
  return {
    ...evaluate([], 0, 0),
    facts: [],
    efficiency: 50,
    dimensions: [],
    metrics: { ...evaluate([], 0, 0).metrics, questions: 10 },
    ...overrides,
  } as Grade
}

const fullReport = report({
  facts: [
    fact('hpi', 2, 1, 'Pain started on Monday'),
    fact('associated', 2, 0, 'No sweating'),
    fact('red_flag', 3, 0, 'Pain at rest'),
    fact('pmh', 1, 1, 'Hypertension'),
    fact('ice', 2, 0.25, 'Worried about his job', 'deflection_accepted'),
  ],
  efficiency: 100,
  dimensions: [
    { name: 'Opening', score: 5, evidence: [] },
    { name: 'Lay language', score: 3, evidence: [] },
    { name: 'Open to focused questions', score: 5, evidence: [] },
    { name: 'Closing summary', score: 1, evidence: [] },
  ],
})

test('base model starts at 30 everywhere', () => {
  const model = baseModel()
  assert.equal(SKILLS.length, 6)
  for (const { id } of SKILLS) assert.equal(model.levels[id], 30)
  assert.equal(model.sessions, 0)
  assert.deepEqual(model.history, [])
})

test('skills carry shown names and explanations', () => {
  assert.deepEqual(
    SKILLS.map((s) => s.name),
    [
      'Exploring the complaint',
      'Warning signs',
      'Background and risks',
      "Patient's perspective",
      'Building trust',
      'Structure and focus',
    ],
  )
  for (const s of SKILLS) assert.ok(s.explanation.endsWith('.'))
})

test('reasons never show a skill id', () => {
  const next = applySession(baseModel(), fullReport, 's1', 'l')
  const text = next.history[0].changes
    .flatMap((c) => c.reasons.map((r) => r.text))
    .join(' ')
  for (const { id } of SKILLS) assert.ok(!text.includes(id))
})

test('level names follow the bands', () => {
  assert.deepEqual([0, 39, 40, 59, 60, 79, 80, 100].map(levelName), [
    'Starting',
    'Starting',
    'Developing',
    'Developing',
    'Solid',
    'Solid',
    'Strong',
    'Strong',
  ])
})

test('a full report gives evidence per skill', () => {
  const e = skillEvidence(fullReport)
  assert.equal(e.complaint, 50)
  assert.equal(e.red_flags, 0)
  assert.equal(e.background, 100)
  assert.equal(e.perspective, 25)
  assert.equal(e.rapport, 75) // opening 100, lay language 50
  assert.equal(e.structure, (100 + 0 + 100) / 3)
})

test('applySession moves levels, records reasons and does not mutate', () => {
  const model = baseModel()
  const next = applySession(model, fullReport, 's1', 'berger-full', 1000)
  assert.deepEqual(model, baseModel())
  assert.equal(next.sessions, 1)
  assert.equal(next.lastLessonId, 'berger-full')
  // First session: gains move 45% of the way, drops only 15%.
  assert.equal(next.levels.complaint, 39) // 30 + 0.45 * (50 - 30)
  assert.equal(next.levels.red_flags, 26) // 30 + 0.15 * (0 - 30)
  assert.equal(next.levels.background, 62) // 30 + 0.45 * (100 - 30)
  assert.equal(next.history.length, 1)
  const change = next.history[0].changes.find((c) => c.skill === 'red_flags')!
  assert.deepEqual(change.reasons, [
    { sign: '-', text: 'Missed: Pain at rest.' },
  ])
  const ice = next.history[0].changes.find((c) => c.skill === 'perspective')!
  assert.match(ice.reasons[0].text, /^Not fully explored: Worried/)
  const structure = next.history[0].changes.find(
    (c) => c.skill === 'structure',
  )!
  assert.deepEqual(
    structure.reasons.map((r) => r.text),
    ['No closing summary (1/5).', 'Efficient questioning (100%).'],
  )
  for (const c of next.history[0].changes) assert.ok(c.reasons.length <= 2)
})

test('worked example after five sessions: before 48, evidence 73 gives 57', () => {
  const model = { ...baseModel(), sessions: 5 }
  model.levels.background = 48
  const r = report({ facts: [fact('pmh', 1, 0.73)] })
  // Halfway through the ramp the up rate is 0.35: 48 + 0.35 * 25 = 56.75.
  assert.equal(applySession(model, r, 's', 'l').levels.background, 57)
})

test('gains count more early and drops count more later', () => {
  assert.equal(learningRate(0, true), 0.45)
  assert.equal(learningRate(0, false), 0.15)
  assert.equal(learningRate(10, true), 0.25)
  assert.equal(learningRate(10, false), 0.35)
  // The ramp stops after ten sessions.
  assert.equal(learningRate(40, true), 0.25)
  // Gains shrink and drops grow monotonically over the ramp.
  for (let n = 1; n <= 10; n++) {
    assert.ok(learningRate(n, true) < learningRate(n - 1, true))
    assert.ok(learningRate(n, false) > learningRate(n - 1, false))
  }
  // The same weak session costs a new student less than an established one.
  const weak = report({ facts: [fact('pmh', 1, 0)] })
  const drop = (sessions: number) => {
    const m = { ...baseModel(), sessions }
    m.levels.background = 60
    return 60 - applySession(m, weak, 's', 'l').levels.background
  }
  assert.equal(drop(0), 9) // 0.15 * 60
  assert.equal(drop(12), 21) // 0.35 * 60
  // And the same strong session lifts a new student further.
  const strong = report({ facts: [fact('pmh', 1, 1)] })
  const gain = (sessions: number) => {
    const m = { ...baseModel(), sessions }
    m.levels.background = 40
    return applySession(m, strong, 's', 'l').levels.background - 40
  }
  assert.equal(gain(0), 27) // 0.45 * 60
  assert.equal(gain(12), 15) // 0.25 * 60
})

test('a quick case with no facts for a skill leaves it unchanged', () => {
  const quick = evaluate([], 0, 0, quickScope(loadCase()))
  const r = { ...quick, metrics: { ...quick.metrics, questions: 5 } } as Grade
  const categories = {
    complaint: ['chief_complaint', 'hpi', 'associated', 'negative'],
    red_flags: ['red_flag'],
    background: [
      'pmh',
      'meds',
      'allergies',
      'family',
      'social',
      'identification',
    ],
    perspective: ['ice'],
  }
  const evidence = skillEvidence(r)
  for (const skill of [
    'complaint',
    'red_flags',
    'background',
    'perspective',
  ] as const) {
    const inScope = r.facts.some((f) => categories[skill].includes(f.category))
    assert.equal(evidence[skill] === null, !inScope)
  }
  const partial = report({
    facts: [fact('hpi', 2, 1), fact('pmh', 1, 0)],
    dimensions: [{ name: 'Opening', score: 5, evidence: [] }],
  })
  assert.equal(skillEvidence(partial).perspective, null)
  const next = applySession(baseModel(), partial, 's', 'l')
  const change = next.history[0].changes.find((c) => c.skill === 'perspective')!
  assert.equal(change.before, change.after)
  assert.equal(change.evidence, null)
  assert.deepEqual(change.reasons, [])
})

test('applying the same session twice changes nothing', () => {
  const once = applySession(baseModel(), fullReport, 's1', 'l')
  assert.equal(applySession(once, fullReport, 's1', 'l'), once)
})

test('a session with fewer than 3 questions moves nothing', () => {
  const short = report({
    ...fullReport,
    metrics: { ...fullReport.metrics, questions: 2 },
  })
  const model = baseModel()
  const next = applySession(model, short, 's1', 'l')
  assert.deepEqual(next, model)
  assert.equal(next.history.length, 0)
})

test('history keeps the newest 10 sessions', () => {
  let model = baseModel()
  for (let i = 0; i < 12; i++)
    model = applySession(model, fullReport, `s${i}`, 'l')
  assert.equal(model.history.length, 10)
  assert.equal(model.history[0].sessionId, 's11')
  assert.equal(model.sessions, 12)
})

test('reason signs match the shown score and wording', () => {
  const r = report({
    facts: [
      fact('red_flag', 3, 0.5, 'Pain at rest.', 'volunteered_not_followed'),
      fact('red_flag', 1, 1, 'Sweating.'),
    ],
    efficiency: 90,
    dimensions: [
      { name: 'Open to focused questions', score: 3, evidence: [] },
      { name: 'Closing summary', score: 5, evidence: [] },
    ],
  })
  const changes = applySession(baseModel(), r, 's', 'l').history[0].changes
  const text = (id: string) => changes.find((c) => c.skill === id)!.reasons
  assert.deepEqual(text('red_flags'), [
    { sign: '-', text: 'Not fully explored: Pain at rest.' },
    { sign: '+', text: 'Found: Sweating.' },
  ])
  // Efficiency 90% is shown as a percentage and gets no minus reason.
  assert.deepEqual(
    text('structure').map((x) => x.text),
    [
      'No move from open to focused questions (3/5).',
      'Closed with a summary (5/5).',
    ],
  )
  const only = report({
    dimensions: [{ name: 'Opening', score: 5, evidence: [] }],
  })
  const o = applySession(baseModel(), only, 's2', 'l').history[0].changes
  assert.deepEqual(o.find((c) => c.skill === 'rapport')!.reasons, [
    { sign: '+', text: 'Introduced yourself (5/5).' },
  ])
  const low = report({ efficiency: 5 })
  const l = applySession(baseModel(), low, 's3', 'l').history[0].changes
  assert.deepEqual(
    l.find((c) => c.skill === 'structure')!.reasons.map((x) => x.text),
    ['Many questions uncovered nothing new (5%).'],
  )
})
