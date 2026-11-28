import assert from 'node:assert/strict'
import test from 'node:test'
import { createPatient, decide } from '../src/engine'
import { evaluate } from '../src/scoring'
import type { SpeechAudit } from '../src/scoring/claims'

const id = 'allergy.penicillin'
function turn(
  n: number,
  say: string,
  part: number,
  status: SpeechAudit['status'] = 'verified',
) {
  const question = 'Do you have any allergies?'
  const decision = decide(createPatient('natural'), question, [], false)
  const audit: SpeechAudit = {
    model: 'fixture',
    status,
    supported: [{ id, part, quote: say }],
    deviations: [],
  }
  return {
    id: String(n),
    input: 'voice' as const,
    createdAt: n,
    deliveredAt: n,
    question,
    decision,
    say,
    audit,
  }
}
test('verified paraphrases accumulate only distinct heard facets and retain their original quotes', () => {
  const a = turn(1, 'Penicillin and I don’t get along.', 0)
  const b = turn(2, 'Penicillin is the one.', 0)
  const c = turn(3, 'As a kid I came out in a rash.', 1)
  const fact = (items: (typeof a)[]) =>
    evaluate(items, 0, 10).facts.find((f) => f.id === id)!
  assert.equal(fact([a, b]).credit, 0.5)
  assert.equal(fact([a, b]).revealedAt, null)
  assert.equal(fact([a, b]).status, 'partially_disclosed')
  const complete = fact([a, b, c])
  assert.equal(complete.credit, 1)
  assert.equal(complete.revealedAt, 3)
  assert.deepEqual(
    complete.sources?.map((s) => [s.turnId, s.quote]),
    [
      ['1', a.say],
      ['3', c.say],
    ],
  )
})
test('unplayed, unavailable, and flagged speech cannot prove a disclosure', () => {
  const a = turn(1, 'It was penicillin.', 0)
  const b = turn(2, 'I got a rash as a child.', 1, 'unavailable')
  const c = turn(3, 'No, it was a heart attack.', 1)
  c.audit.deviations.push(c.say)
  const report = evaluate([{ ...a, deliveredAt: null }, b, c], 0, 10)
  assert.equal(report.facts.find((f) => f.id === id)?.disclosureFraction, 0)
  assert.equal(report.speechReview?.provisional, true)
  assert.deepEqual(
    report.speechReview?.issues.map((i) => i.transcript),
    [b.say, c.say],
  )
})
test('legacy replay retains its historical report shape and full scripted disclosure', () => {
  const { audit: _audit, ...legacy } = turn(1, 'unused', 0)
  legacy.say = legacy.decision.say
  const report = evaluate([legacy], 0, 10)
  assert.equal('speechReview' in report, false)
  const f = report.facts.find((f) => f.id === id)!
  assert.equal('sources' in f, false)
  assert.equal(f.credit, 1)
})

test('a verified request for repetition credits the rest-pain inquiry without evidence of an answer', () => {
  const question = 'Does the pain ever come on at rest?'
  const decision = decide(createPatient('review'), question, [])
  assert.equal(
    decision.matches.find((m) => m.id === 'rf.rest_pain')?.unlocked,
    true,
  )
  const say = 'Could you repeat that?'
  const t = turn(1, say, 0)
  const report = evaluate(
    [{ ...t, question, decision, audit: { ...t.audit, supported: [] } }],
    0,
    10,
  )
  const fact = report.facts.find((f) => f.id === 'rf.rest_pain')!
  assert.equal(fact.status, 'asked_unanswered')
  assert.equal(fact.credit, 0.25)
  assert.equal(fact.disclosureFraction, 0)
  assert.equal(fact.revealedAt, null)
  assert.equal(fact.questionTurnId, t.id)
  assert.ok(report.unresolvedCritical.some((f) => f.id === fact.id))
})

test('a guarded smoking acknowledgment distinguishes status from the unanswered exposure history', () => {
  const question = 'Do you smoke?'
  const decision = decide(createPatient('review'), question, [])
  const say = 'Yes, I smoke.'
  const t = turn(1, say, 0)
  decision.lines = [
    { id: 'soc.smoking', kind: 'deflected', text: say, volunteered: false },
  ]
  const report = evaluate(
    [{ ...t, question, decision, audit: { ...t.audit, supported: [] } }],
    0,
    10,
  )
  const fact = report.facts.find((f) => f.id === 'soc.smoking')!
  assert.equal(fact.status, 'smoking_acknowledged')
  assert.equal(fact.credit, 0.25)
  assert.equal(fact.disclosureFraction, 0)
  assert.equal(fact.patientWords, say)
})

test('a reply already playing when the caption comes back blank does not earn student inquiry credit', () => {
  const t = turn(1, 'I smoke.', 0)
  const decision = decide(createPatient('held'), 'Do you smoke?', [])
  decision.lines = [
    { id: 'soc.smoking', kind: 'deflected', volunteered: false, text: t.say },
  ]
  const ghost = {
    ...t,
    ignoredInput: 'empty_transcript' as const,
    decision,
    audit: { ...t.audit, supported: [] },
  }
  const report = evaluate([ghost], 0, 10)
  assert.equal(report.timeline[0].say, t.say)
  assert.equal(report.metrics.questions, 0)
  assert.equal(report.facts.find((f) => f.id === 'soc.smoking')?.credit, 0)
})
