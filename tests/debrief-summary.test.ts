import assert from 'node:assert/strict'
import test from 'node:test'
import { summarize } from '../src/components/debrief/summary'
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
  assert.ok(s.topics.every((t) => t.found === 0))
  assert.equal(
    s.topics.reduce((n, t) => n + t.total, 0),
    total,
  )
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
  const penicillin = s.topics.find((t) => t.name === 'Background')!
  assert.ok(penicillin.segments.some(Boolean))
  assert.equal(
    s.topics.reduce((n, t) => n + t.found, 0),
    s.found,
  )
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
  assert.deepEqual(s.topics, [
    { name: 'X', found: 1, total: 2, segments: [false, true] },
  ])
})
