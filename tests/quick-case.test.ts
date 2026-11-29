import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { POST } from '../src/app/api/sessions/route'
import {
  createPatient,
  decide,
  loadCase,
  type HistoryTurn,
} from '../src/engine'
import { evaluate, quickScope } from '../src/scoring'
import { createSession, finish, type Session } from '../src/server/records'

const patientCase = loadCase()
const quickIds = patientCase.quick!.fact_ids
const byId = (id: string) => patientCase.facts.find((f) => f.id === id)!
const outside = byId('allergy.penicillin')

// Rapport falls after a deflected question, so the guarded findings are asked first.
const guarded = ['ice.concern_job', 'fam.father_mi', 'soc.smoking']
const prelude = [
  'Hello, my name is Dr Lee. Could you confirm your name?',
  'This is confidential.',
  'Many people find this hard to talk about.',
  "I'm sorry you are going through this, it sounds worrying.",
  'Take your time, there is no rush.',
]
const wording: Record<string, string[]> = {
  'id.name_age': ['Could you confirm your name and age?'],
  'cc.chest_tightness': ['What brings you in today?'],
  'hpi.onset': ['When did it start?'],
  'hpi.trigger_exertion': ['What brings it on?'],
  'hpi.radiation': ['Does it spread into your arm, jaw or back?'],
  'rf.rest_pain': ['Do you get it at rest or at night?'],
  'meds.ramipril': ['What dose of ramipril do you take?'],
  'soc.smoking': ['Do you smoke?', 'How many a day, and for how many years?'],
  'fam.father_mi': ['Does anyone in your family have heart problems?'],
  'ice.concern_job': [
    'What do you do for work?',
    "I'm worried about what this could mean for your job.",
    'Is anything worrying you about what this means for work?',
  ],
  'allergy.penicillin': ['Are you allergic to anything?'],
}

// Drives the real engine with typed questions until the patient reveals each finding.
function interview(
  seed: string,
  plan: { id: string; at: number }[],
  extra: { id: string; at: number }[] = [],
) {
  const state = createPatient(seed)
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
    return decision
  }
  ask('', 0, true)
  if (plan.length + extra.length) for (const q of prelude) ask(q, 1)
  const steps = [...plan, ...extra]
  const rank = (id: string) =>
    guarded.includes(id) ? guarded.indexOf(id) : guarded.length
  steps.sort((a, b) => rank(a.id) - rank(b.id))
  for (const { id, at } of steps) {
    for (const q of wording[id]) {
      ask(q, at)
      if (reveals(history, id)) break
    }
  }
  return history
}

function reveals(history: HistoryTurn[], id: string) {
  return history.some((t) =>
    t.decision.lines.some((l) => l.id === id && l.kind === 'revealed'),
  )
}

function seedFor(ids: string[]) {
  for (let i = 0; i < 200; i++) {
    const seed = 'quick-' + i
    const plan = ids.map((id) => ({ id, at: 10 }))
    const history = interview(seed, plan)
    if (ids.every((id) => reveals(history, id))) return seed
  }
  throw new Error('No seed unlocks every finding')
}

const wanted = [...quickIds, outside.id]
const seed = seedFor(wanted)
const at = (ids: string[], seconds: number, extra: string[] = []) =>
  interview(
    seed,
    ids.map((id) => ({ id, at: seconds })),
    extra.map((id) => ({ id, at: seconds })),
  )
const run = (history: HistoryTurn[], scope = quickScope(), end = 400_000) =>
  evaluate(history, 0, end, scope)

test('the quick scope comes from the case file', () => {
  assert.deepEqual(quickScope(), {
    length: 'quick',
    factIds: quickIds,
    timeBudgetS: 180,
  })
  assert.equal(quickIds.length, 10)
  assert.equal(
    quickIds.every((id) => patientCase.facts.some((f) => f.id === id)),
    true,
  )
})

test('an empty quick interview scores zero over the ten scoped findings', () => {
  const report = run([])
  assert.equal(report.coverage, 0)
  assert.equal(report.facts.length, 10)
  assert.deepEqual(report.facts.map((f) => f.id).sort(), [...quickIds].sort())
  assert.deepEqual(report.alsoFound, [])
  assert.deepEqual(report.scope, {
    length: 'quick',
    findings: 10,
    // A short visit is a hand-picked list, so all of it is the target.
    target: 10,
    targetFound: 0,
    timeBudgetS: 180,
  })
  assert.equal(report.unresolvedCritical.length, 6)
  assert.equal(
    report.unresolvedCritical.every((m) => quickIds.includes(m.id)),
    true,
  )
  assert.equal(report.advice.length, 3)
})

test('ten findings inside half the budget give full coverage', () => {
  const history = at(quickIds, 60)
  const report = run(history)
  assert.equal(report.coverage, 100)
  assert.equal(report.disclosureCoverage, 100)
  assert.equal(report.untimedCoverage, 100)
  assert.deepEqual(report.criticalMisses, [])
  assert.deepEqual(report.unresolvedCritical, [])
  // Asking about the licence worry first asks about work, which is outside the scope.
  assert.deepEqual(
    report.alsoFound.map((f) => f.id),
    ['soc.occupation'],
  )
  assert.deepEqual(Object.values(report.groups), [100, 100, 100, 100, 100])
})

test('a finding outside the scope changes no score and is listed apart', () => {
  const before = run(at(quickIds.slice(0, 5), 60))
  const after = run(at(quickIds.slice(0, 5), 60, [outside.id]))
  assert.equal(
    reveals(at(quickIds.slice(0, 5), 60, [outside.id]), outside.id),
    true,
  )
  const strip = ({ timeline, alsoFound, metrics, ...rest }: typeof before) =>
    rest
  assert.deepEqual(strip(after), strip(before))
  // The header counts every question asked. Efficiency counts the scored ones.
  assert.equal(after.metrics.questions, before.metrics.questions + 1)
  assert.equal(after.metrics.scoredQuestions, before.metrics.scoredQuestions)
  assert.equal(before.metrics.scoredQuestions, before.metrics.questions)
  assert.deepEqual(
    after.alsoFound.map((f) => f.id),
    [outside.id],
  )
  assert.equal(after.alsoFound[0].revealedAt, 60_000)
  assert.deepEqual(
    Object.keys(after.alsoFound[0]).sort(),
    Object.keys(after.facts[0]).sort(),
  )
  assert.equal(
    after.facts.some((f) => f.id === outside.id),
    false,
  )
})

test('an out-of-scope miss is not a miss, a critical miss or advice in a quick case', () => {
  const critical = patientCase.facts.find(
    (f) => !quickIds.includes(f.id) && f.clinical_weight === 3,
  )!
  const full = evaluate([], 0, 400_000)
  assert.equal(full.criticalMisses.includes(critical.truth), true)
  const quick = run([])
  assert.equal(quick.criticalMisses.includes(critical.truth), false)
  assert.equal(
    quick.unresolvedCritical.some((m) => m.id === critical.id),
    false,
  )
  assert.equal(
    quick.advice.every((a) =>
      quickIds.some((id) => byId(id).debrief_hint === a),
    ),
    true,
  )
})

test('the time factor runs from half to the full quick budget', () => {
  const critical = 'rf.rest_pain'
  const factor = (seconds: number) =>
    run(at([critical], seconds)).facts.find((f) => f.id === critical)!
      .timeFactor
  assert.equal(factor(60), 1)
  assert.equal(factor(90), 1)
  assert.equal(factor(135), 0.85)
  assert.equal(factor(200), 0.7)
  const full = (seconds: number) =>
    evaluate(at([critical], seconds), 0, 600_000).facts.find(
      (f) => f.id === critical,
    )!.timeFactor
  assert.equal(full(200), 1)
  assert.equal(full(240), 1)
  assert.equal(full(360), 0.85)
  assert.equal(full(480), 0.7)
  assert.equal(full(560), 0.7)
})

test('a full interview is graded as before apart from the two new fields', () => {
  const history = at(wanted, 100, ['id.name_age'])
  const plain = evaluate(history, 0, 400_000)
  const { alsoFound, scope, ...rest } = plain
  assert.deepEqual(alsoFound, [])
  assert.deepEqual(scope, {
    length: 'full',
    findings: 28,
    target: 12,
    targetFound: 11,
    timeBudgetS: 480,
  })
  assert.equal(plain.facts.length, patientCase.facts.length)
  assert.deepEqual(evaluate(history, 0, 400_000, undefined), plain)
  assert.notDeepEqual(run(history).facts, plain.facts)
  assert.equal(Object.hasOwn(rest, 'facts'), true)
})

test('createSession and finish carry the length into the report', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-quick-'))
  const quick = createSession('text', 'quick').s
  assert.equal(quick.length, 'quick')
  finish(quick)
  assert.equal(quick.report?.scope.length, 'quick')
  assert.equal(quick.report?.facts.length, 10)
  const full = createSession('text').s
  assert.equal(full.length, 'full')
  finish(full)
  assert.equal(full.report?.scope.length, 'full')
  const old = createSession('text').s as Partial<Session> & Session
  delete old.length
  finish(old)
  assert.equal(old.report?.scope.length, 'full')
  assert.equal(old.report?.facts.length, patientCase.facts.length)
})

test('POST /api/sessions accepts quick and full and rejects anything else', async () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-route-'))
  const post = (payload: unknown) =>
    POST(
      new Request('http://localhost/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    )
  assert.equal(
    (await (await post({ mode: 'text', length: 'quick' })).json()).length,
    'quick',
  )
  assert.equal((await (await post({ mode: 'text' })).json()).length, 'full')
  assert.equal(
    (await (await post({ mode: 'text', length: 'full' })).json()).length,
    'full',
  )
  const bad = await post({ mode: 'text', length: 'long' })
  assert.equal(bad.status, 400)
  assert.equal((await post({ mode: 'text', length: null })).status, 400)
})

test('a scope without a positive time budget is refused', () => {
  for (const timeBudgetS of [0, -1, Number.NaN])
    assert.throws(
      () => run([], { ...quickScope(), timeBudgetS }),
      /time budget must be above 0/,
    )
})
