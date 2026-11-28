import assert from 'node:assert/strict'
import test from 'node:test'
import { bySkill, summarize, tryNext } from '../src/components/debrief/summary'
import { createPatient, decide, loadCase } from '../src/engine'
import { evaluate } from '../src/scoring'

const patientCase = loadCase()

function turnFor(question: string, i: number) {
  const decision = decide(createPatient('summary'), question, [])
  return {
    id: 't' + i,
    input: 'typed' as const,
    question,
    decision,
    say: decision.say,
    createdAt: i * 10,
    deliveredAt: i * 10 + 1,
  }
}

test('an empty interview uncovers nothing and names every critical miss', () => {
  const report = evaluate([], 0, 0)
  const s = summarize(report)
  const total = patientCase.facts.length
  assert.equal(s.total, total)
  assert.equal(s.found, 0)
  assert.equal(s.missed, total)
  assert.equal(s.critical, report.unresolvedCritical.length)
  assert.ok(s.critical > 0)
  assert.equal(
    s.sentence,
    `You missed ${s.critical} critical findings. The ${total} you missed are below, each with a question that opens it.`,
  )
  assert.equal(s.missedFacts.length, total)
  assert.ok(s.missedFacts.slice(0, s.critical).every((f) => f.critical))
})

test('a partial interview counts delivered findings and matches the report', () => {
  const report = evaluate(
    [
      turnFor('Are you allergic to any medicines?', 1),
      turnFor('Do you take any tablets?', 2),
    ],
    0,
    100,
  )
  const s = summarize(report)
  const revealed = report.facts.filter((f) => f.revealedAt !== null)
  assert.ok(revealed.length > 0 && revealed.length < s.total)
  assert.equal(s.found, revealed.length)
  assert.equal(s.found + s.missed, s.total)
  assert.equal(s.critical, report.unresolvedCritical.length)
  assert.equal(s.missedFacts.length, s.missed)
  assert.ok(s.missedFacts.every((f) => f.revealedAt === null))
})

test('a complete interview says nothing was missed', () => {
  const facts = patientCase.facts.map((f, i) => ({
    id: f.id,
    group: i % 2 ? 'Social' : 'Background',
    critical: f.clinical_weight === 3,
    revealedAt: 5,
  }))
  const s = summarize({
    facts: facts as never,
    unresolvedCritical: [],
  })
  assert.equal(s.found, s.total)
  assert.equal(s.missed, 0)
  assert.equal(s.sentence, 'You found every finding.')
  assert.deepEqual(s.missedFacts, [])
})

test('one missed and one critical use the singular', () => {
  const facts = [
    { id: 'a', group: 'X', critical: true, revealedAt: null },
    { id: 'b', group: 'X', critical: false, revealedAt: 1 },
  ]
  const s = summarize({
    facts: facts as never,
    unresolvedCritical: [{ id: 'a' }] as never,
  })
  assert.equal(
    s.sentence,
    'You missed 1 critical finding. The one you missed is below, with a question that opens it.',
  )
})

const fact = (
  id: string,
  category: string,
  found: boolean,
  extra: Record<string, unknown> = {},
) => ({
  id,
  category,
  critical: false,
  status: found ? 'found' : 'missed',
  revealedAt: found ? 1 : null,
  ...extra,
})
const dims = [
  { name: 'Opening', score: 5, evidence: [] },
  { name: 'Lay language', score: 3, evidence: [] },
  { name: 'Open to focused questions', score: 5, evidence: [] },
  { name: 'Closing summary', score: 1, evidence: [] },
]

test('findings group into the six skills, each finding exactly once', () => {
  const report = evaluate(
    [
      turnFor('Are you allergic to any medicines?', 1),
      turnFor('Do you take any tablets?', 2),
    ],
    0,
    100,
  )
  const areas = bySkill(report)
  assert.deepEqual(
    areas.map((a) => a.name),
    [
      'Exploring the complaint',
      'Warning signs',
      'Background and risks',
      "Patient's perspective",
      'Building trust',
      'Structure and focus',
    ],
  )
  const facts = areas.flatMap((a) => [...a.found, ...a.missed])
  assert.equal(facts.length, report.facts.length)
  assert.equal(new Set(facts.map((f) => f.id)).size, report.facts.length)
  const warning = areas.find((a) => a.id === 'red_flags')!
  assert.ok(
    [...warning.found, ...warning.missed].every(
      (f) => f.category === 'red_flag',
    ),
  )
  const background = areas.find((a) => a.id === 'background')!
  assert.ok(background.found.some((f) => f.id === 'allergy.penicillin'))
  assert.equal(
    background.count,
    `${background.found.length} of ${background.found.length + background.missed.length}`,
  )
  // Found segments fill from the left.
  assert.deepEqual(
    background.segments,
    [...background.segments].sort((a, b) => Number(b) - Number(a)),
  )
  const trust = areas.find((a) => a.id === 'rapport')!
  assert.equal(trust.kind, 'dimensions')
  assert.ok(trust.dimensions.every((d) => d.name !== 'Closing summary'))
  assert.match(trust.count, /^\d\.\d \/ 5$/)
  // No internal category names leak into what the page shows.
  assert.ok(areas.every((a) => !/red_flag|hpi|ice\b/.test(a.name + a.count)))
})

test('at first only the sections with critical gaps open, two at most', () => {
  const report = {
    facts: [
      fact('a', 'red_flag', false, { critical: true }),
      fact('b', 'red_flag', false, { critical: true }),
      fact('c', 'hpi', false, { critical: true }),
      fact('d', 'meds', false, { critical: true }),
      fact('e', 'ice', false),
    ],
    alsoFound: [],
    dimensions: dims,
    efficiency: 50,
  }
  const areas = bySkill(report as never)
  const open = areas.filter((a) => a.open).map((a) => a.id)
  assert.equal(open.length, 2)
  assert.ok(open.includes('red_flags'))
  assert.equal(areas.find((a) => a.id === 'red_flags')!.critical, 2)
})

test('without critical gaps the weakest section opens', () => {
  const report = {
    facts: [
      fact('a', 'hpi', true),
      fact('b', 'hpi', false),
      fact('c', 'ice', false),
      fact('d', 'ice', false),
      fact('e', 'social', true),
      fact('f', 'social', false, { status: 'deflection_accepted' }),
    ],
    alsoFound: [],
    dimensions: dims,
    efficiency: 50,
  }
  const areas = bySkill(report as never)
  assert.deepEqual(
    areas.filter((a) => a.open).map((a) => a.id),
    ['perspective'],
  )
  assert.equal(areas.find((a) => a.id === 'background')!.deflected, 1)
})

test('a quick case lists ungraded skills last and keeps extra findings', () => {
  const report = {
    facts: [fact('a', 'hpi', true), fact('b', 'red_flag', false)],
    alsoFound: [fact('c', 'meds', true)],
    dimensions: dims,
    efficiency: 80,
  }
  const areas = bySkill(report as never)
  assert.deepEqual(
    areas.slice(-2).map((a) => [a.id, a.inSession, a.open]),
    [
      ['background', false, false],
      ['perspective', false, false],
    ],
  )
  assert.deepEqual(
    areas.find((a) => a.id === 'background')!.extra.map((f) => f.id),
    ['c'],
  )
})

test('a hint phrased as a question becomes “Try asking”', () => {
  assert.deepEqual(tryNext({ hint: 'Any fainting?' }, 'warning signs'), {
    eyebrow: 'Try asking',
    text: '“Any fainting?”',
  })
  assert.equal(
    tryNext({ hint: 'Introduce yourself.' }, 'x').eyebrow,
    'Try this',
  )
})
