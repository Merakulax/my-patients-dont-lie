import assert from 'node:assert/strict'
import test from 'node:test'
import { findingsLine } from '../src/components/debrief/progress'
import { summarize } from '../src/components/debrief/summary'
import {
  createPatient,
  decide,
  loadCase,
  studentOpening,
  type HistoryTurn,
} from '../src/engine'
import { evaluate } from '../src/scoring'
import { findingGoal, findingTarget } from '../src/shared/par'
import type { Grade } from '../src/shared/session'
import { applySession, baseModel } from '../src/student/model'

// A short visit is measured against what its time allows (#71).

const room2 = loadCase('gp-002')
const room1 = loadCase('gp-001')
const critical = (c: typeof room2) =>
  c.facts.filter((f) => f.clinical_weight === 3 || f.red_flag).map((f) => f.id)
const others = (c: typeof room2) =>
  c.facts.filter((f) => !critical(c).includes(f.id)).map((f) => f.id)

// One typed question per finding, each answered in full.
function found(ids: string[]): HistoryTurn[] {
  return ids.map((id, i) => ({
    id: String(i),
    question: `Question about ${id}?`,
    say: id,
    createdAt: (i + 1) * 1000,
    deliveredAt: (i + 1) * 1000,
    input: 'typed',
    decision: {
      say: id,
      emotion: 'neutral',
      matches: [
        {
          id,
          ask: 'direct',
          probability: 1,
          roll: 0,
          attempt: 1,
          unlocked: true,
        },
      ],
      lines: [{ id, kind: 'revealed', text: id, volunteered: false }],
      rapportBefore: 1,
      rapportAfter: 1,
      events: [],
      isQuestion: true,
      seed: 's',
      opening: false,
    },
  }))
}
const grade = (c: typeof room2, ids: string[]) =>
  evaluate(found(ids), 0, 60_000, undefined, c)

test('the target is twice the card goal, and the whole list in a short visit', () => {
  const visit = { minutes: 5, findings: 13, critical: 4 }
  assert.equal(findingGoal(visit), 4)
  assert.equal(findingTarget(visit), 8)
  assert.equal(findingTarget({ minutes: 8, findings: 28, critical: 7 }), 12)
  // Never fewer than the critical findings, never more than the visit holds.
  assert.equal(findingTarget({ minutes: 3, findings: 20, critical: 9 }), 9)
  assert.equal(findingTarget({ minutes: 10, findings: 5, critical: 1 }), 5)
  assert.equal(
    findingTarget({ minutes: 3, findings: 10, critical: 6, quick: true }),
    10,
  )
})

test('meeting the card goal in Room 2 reads as 60% History, not 47%', () => {
  const report = grade(room2, critical(room2))
  assert.equal(critical(room2).length, 4)
  // 12 of 20 target points. Against all 25.8 points of the case it was 47.
  assert.equal(report.coverage, 60)
  assert.deepEqual(
    [report.scope.findings, report.scope.target, report.scope.targetFound],
    [13, 8, 4],
  )
  assert.equal(
    findingsLine(summarize(report as Grade)),
    '4 of 8 target findings',
  )
})

test('the target filled with the right findings is a full ring', () => {
  const twos = room2.facts
    .filter((f) => f.clinical_weight === 2 && f.difficulty <= 2)
    .map((f) => f.id)
    .slice(0, 4)
  const report = grade(room2, [...critical(room2), ...twos])
  assert.equal(report.coverage, 100)
  // More findings change nothing in the ring and show as extra in the legend.
  const all = grade(
    room2,
    room2.facts.map((f) => f.id),
  )
  assert.equal(all.coverage, 100)
  assert.equal(
    findingsLine(summarize(all as Grade)),
    '8 of 8 target findings, +5 more',
  )
})

test('other findings never stand in for a critical one', () => {
  // Every non-critical finding, no critical one: capped at the other places.
  const r2 = grade(room2, others(room2))
  assert.equal(r2.coverage, 40) // 8 of 20
  assert.equal(r2.scope.targetFound, 4)
  assert.equal(
    findingsLine(summarize(r2 as Grade)),
    '4 of 8 target findings, +5 more',
  )
  // In Room 1 the 21 other findings hold more points than the whole target.
  const r1 = grade(room1, others(room1))
  assert.equal(r1.scope.target, 12)
  assert.equal(r1.coverage, 32) // 10 of 31
  assert.equal(r1.unresolvedCritical.length, 7)
  // Six of the seven critical findings, the card goal: 18 of 31.
  assert.equal(grade(room1, critical(room1).slice(0, 6)).coverage, 58)
})

test('a report from before the target keeps its old legend', () => {
  assert.equal(findingsLine({ found: 4, total: 13 }), '4 of 13 findings')
})

// Typed questions through the real engine, 15 seconds apart.
function interview(questions: string[], caseId = 'gp-002') {
  const state = createPatient('demo-1', caseId)
  const history: HistoryTurn[] = []
  const ask = (question: string, at: number, opening = false) => {
    const decision = decide(state, question, history, opening)
    history.push({
      id: String(history.length),
      question,
      say: decision.say,
      createdAt: at * 1000,
      deliveredAt: at * 1000,
      decision,
      input: opening ? 'opening' : 'typed',
    })
  }
  ask('', 0, true)
  questions.forEach((q, i) => ask(q, (i + 1) * 15))
  return evaluate(
    history,
    0,
    (questions.length + 1) * 15_000,
    undefined,
    loadCase(caseId),
  )
}
const dimension = (report: ReturnType<typeof interview>, name: string) =>
  report.dimensions.find((d) => d.name === name)

const demo = [
  "Hello, I'm Dr Lee, a medical student. Can you tell me more about the wheezing?",
  'What were you doing just before it started?',
  'Does it wake you at night?',
  'Are you short of breath right now?',
]

test('a four-question Room 2 demo gets fair rings', () => {
  const report = interview(demo)
  // Before this change the same interview scored 47 / 40 / 63 and 47 overall.
  assert.deepEqual(
    [report.coverage, report.communication, report.efficiency, report.overall],
    [60, 63, 100, 65],
  )
  assert.equal(
    findingsLine(summarize(report as Grade)),
    '4 of 8 target findings',
  )
  assert.equal(report.metrics.redundant, 0)
  // Complaint and Perspective are what Room 2 trains.
  const model = applySession(baseModel(), report as Grade, 's', 'l', 1, [
    'complaint',
    'perspective',
  ])
  const change = (id: string) =>
    model.history[0].changes.find((c) => c.skill === id)!
  // No time for the background: the bar stays instead of dropping to 26.
  assert.deepEqual(
    [change('background').after, change('background').evidence],
    [30, null],
  )
  assert.equal(change('perspective').after, 26)
  assert.ok(change('red_flags').after > 30)
})

test('the first question about a volunteered finding is useful, a repeat is not', () => {
  const followUp = interview(['Can you tell me more about the wheezing?'])
  assert.deepEqual(
    [followUp.metrics.useful, followUp.metrics.redundant],
    [1, 0],
  )
  assert.equal(followUp.facts.find((f) => f.id === 'cc.wheeze')!.credit, 1)
  const repeated = interview([
    'Can you tell me more about the wheezing?',
    'Can you tell me more about the wheezing?',
  ])
  assert.deepEqual(
    [repeated.metrics.useful, repeated.metrics.redundant],
    [1, 1],
  )
})

test('Opening is 5 with an identity check, 3 without, 1 with no introduction', () => {
  assert.equal(studentOpening(room2, ['Good evening, I am Dr Lee.']), 'self')
  assert.equal(
    studentOpening(room2, ["Hey, I'm Dr Lee. Who am I speaking with?"]),
    'full',
  )
  assert.equal(studentOpening(room2, ['Hello. What happened?']), 'none')
  const self = interview([
    "Hello, I'm Dr Lee, a medical student.",
    ...demo.slice(1),
  ])
  assert.equal(dimension(self, 'Opening')!.score, 3)
  assert.deepEqual(dimension(self, 'Opening')!.evidence, ['1'])
  const full = interview([
    "Hello, I'm Dr Lee. Could you confirm your name?",
    ...demo.slice(1),
  ])
  assert.equal(dimension(full, 'Opening')!.score, 5)
  const none = interview(['What happened?', ...demo.slice(1)])
  assert.equal(dimension(none, 'Opening')!.score, 1)
  // The reason shown for a 3 does not claim there was no introduction.
  const model = applySession(baseModel(), self as Grade, 's', 'l')
  const reasons = model.history[0].changes
    .find((c) => c.skill === 'rapport')!
    .reasons.map((r) => r.text)
    .join(' ')
  assert.doesNotMatch(reasons, /No introduction/)
})

test('a missing closing summary only counts once the interview is long enough', () => {
  // Four questions: too short to expect a summary.
  assert.equal(dimension(interview(demo), 'Closing summary'), undefined)
  // A summary that was given always counts.
  const summed = interview([
    ...demo.slice(0, 3),
    'Let me check I have this right: it started at rehearsal and wakes you at night.',
  ])
  assert.equal(dimension(summed, 'Closing summary')!.score, 5)
  // Five questions and no summary: it counts against the student.
  const long = interview([...demo, 'Do you take any medication?'])
  assert.equal(dimension(long, 'Closing summary')!.score, 1)
})

test('a critical finding left open is named at the top of the debrief', () => {
  const missed = grade(room2, others(room2))
  assert.equal(
    summarize(missed as Grade).safety,
    '4 critical findings are still open. They are marked Critical below, each with a question that opens it.',
  )
  const one = grade(room2, critical(room2).slice(1))
  assert.match(
    summarize(one as Grade).safety!,
    /^1 critical finding is still open\. It is marked/,
  )
  assert.equal(summarize(grade(room2, critical(room2)) as Grade).safety, null)
})
