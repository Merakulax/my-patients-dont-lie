import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { POST } from '../src/app/api/sessions/route'
import { createPatient, decide, loadCase } from '../src/engine'
import { validateCase, type CaseFile } from '../src/engine/case/validate'
import { evaluate } from '../src/scoring'
import {
  addTurn,
  confirm,
  createSession,
  exportRecord,
  finish,
  RequestError,
  snapshot,
} from '../src/server/records'
import { callSettings } from '../src/server/realtime'

const file = (): CaseFile =>
  JSON.parse(readFileSync('cases/kappel.json', 'utf8'))
const fact = (c: CaseFile, id: string) => c.facts.find((f) => f.id === id)!

// Puts a renamed copy of the case in its own folder and points the loader at it.
function withRenamedCase<T>(run: (caseId: string) => T | Promise<T>) {
  const copy = file()
  copy.case_id = 'cardio-002-keller'
  copy.grading_id = 'keller'
  copy.demographics = { ...copy.demographics, name: 'Maria Keller', age: 61 }
  copy.demographics.sex = 'female'
  const directory = mkdtempSync(join(tmpdir(), 'rounds-cases-'))
  writeFileSync(join(directory, 'anything.json'), JSON.stringify(copy))
  const before = process.env.CASES_DIR
  process.env.CASES_DIR = directory
  const restore = () => {
    if (before === undefined) delete process.env.CASES_DIR
    else process.env.CASES_DIR = before
  }
  return Promise.resolve(run(copy.case_id)).finally(restore)
}

test('the case in cases/ is valid and has the agreed shape', () => {
  assert.deepEqual(validateCase(file()), [])
  const patientCase = loadCase()
  assert.equal(patientCase.facts.length, 28)
  assert.equal(
    patientCase.facts.reduce((sum, f) => sum + f.clinical_weight, 0),
    56,
  )
  assert.deepEqual(
    [1, 2, 3, 4].map(
      (level) => patientCase.facts.filter((f) => f.difficulty === level).length,
    ),
    [6, 15, 6, 1],
  )
})

test('a copied case under a new id plays as the renamed patient', async () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-copy-'))
  await withRenamedCase(async (caseId) => {
    const { s } = createSession('text', 'full', caseId)
    assert.equal(s.profile, caseId)
    assert.deepEqual(snapshot(s).patient, { name: null, age: null })
    confirm(s, addTurn(s, 'who', 'Can you confirm your name and age?', 'typed'))
    assert.deepEqual(snapshot(s).patient, { name: 'Maria Keller', age: 61 })
    finish(s)
    assert.equal(s.report?.facts.length, 28)
    assert.equal(exportRecord(s).gradingVersion, 'keller-v1')

    const response = await POST(
      new Request('http://localhost/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'text', caseId }),
      }),
    )
    assert.equal(response.status, 200)
    const settings = JSON.stringify(callSettings(loadCase(caseId)))
    assert.match(settings, /Maria Keller about how she feels and her everyday/)
    assert.match(settings, /what Maria can disclose/)
  })
  // Back in the normal folder the copy does not exist.
  assert.throws(
    () => createSession('text', 'full', 'cardio-002-keller'),
    (error) => error instanceof RequestError && error.status === 400,
  )
  assert.throws(() => createSession('text', 'full', '../berger'), RequestError)
})

test('POST /api/sessions refuses a case that does not exist', async () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-nocase-'))
  const post = (payload: unknown) =>
    POST(
      new Request('http://localhost/api/sessions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    )
  assert.equal((await post({ mode: 'text', caseId: 'nobody' })).status, 400)
  assert.equal((await post({ mode: 'text', caseId: 7 })).status, 400)
  assert.equal((await post({ mode: 'text' })).status, 200)
})

test('a patient state without a case id is the default case', () => {
  const state = createPatient('seed')
  assert.deepEqual(state, { seed: 'seed' })
  assert.match(decide(state, '', [], true).say, /probably nothing/)
})

test('broken cases are refused with a clear error', () => {
  const broken = (change: (c: CaseFile) => void) => {
    const c = file()
    change(c)
    return validateCase(c).join('\n')
  }
  assert.match(
    broken((c) => (c.facts[1].id = c.facts[0].id)),
    /fact id "id\.name_age" is used more than once/,
  )
  assert.match(
    broken((c) => (fact(c, 'hpi.radiation').deflection = 'Not really.')),
    /"hpi\.radiation" has a deflection at difficulty 2/,
  )
  assert.match(
    broken((c) => (fact(c, 'fam.father_mi').emotional_cue!.fires_on = 'x.y')),
    /emotional cue fires on "x\.y", which is not a fact/,
  )
  assert.match(
    broken((c) => (c.persona.emotion_triggers[1].on = 'fam.mother')),
    /emotion trigger names "fam\.mother", which is not a fact/,
  )
  assert.match(
    broken((c) => {
      ;(fact(c, 'soc.alcohol') as { rule?: string }).rule = 'never_tells'
    }),
    /"soc\.alcohol": the rule "never_tells" is not known/,
  )
  assert.match(
    broken((c) => (fact(c, 'soc.alcohol').topic = 'tobacco')),
    /topic "tobacco" is used by "soc\.smoking" and "soc\.alcohol"/,
  )
  assert.match(
    broken((c) => (fact(c, 'soc.drugs').difficulty = 3)),
    /"soc\.drugs" is a "none" answer at difficulty 3/,
  )
  assert.match(
    broken((c) => (fact(c, 'hpi.onset').clinical_weight = 5)),
    /"hpi\.onset": "clinical_weight" must be 1, 2 or 3/,
  )
  assert.match(
    broken((c) => (c.persona.rapport_threshold = 1.4)),
    /"persona\.rapport_threshold" must be a number from 0 to 1/,
  )
  assert.match(
    broken((c) => (fact(c, 'neg.resp').cues.direct = 'cough(')),
    /"neg\.resp" needs "cues\.direct" as a valid pattern/,
  )
  assert.match(
    broken((c) => c.quick!.fact_ids.push('hpi.nothing')),
    /"quick\.fact_ids" names "hpi\.nothing"/,
  )
})

test('a broken case file cannot start a session', async () => {
  const c = file()
  c.case_id = 'broken'
  c.facts[1].id = c.facts[0].id
  const directory = mkdtempSync(join(tmpdir(), 'rounds-broken-'))
  writeFileSync(join(directory, 'broken.json'), JSON.stringify(c))
  const before = process.env.CASES_DIR
  process.env.CASES_DIR = directory
  try {
    assert.throws(() => loadCase('broken'), /is not valid:\n- The fact id/)
    assert.throws(() => createSession('text', 'full', 'broken'), RequestError)
  } finally {
    if (before === undefined) delete process.env.CASES_DIR
    else process.env.CASES_DIR = before
  }
})

test('a session exported before cases were files re-grades to the same report', () => {
  const record = JSON.parse(
    readFileSync('tests/fixtures/session-before-case-files.json', 'utf8'),
  )
  assert.equal(record.state.caseId, undefined)
  const report = evaluate(
    record.turns,
    record.startedAt,
    record.endedAt,
    undefined,
    loadCase(record.profile),
  )
  // The stored report is older than the count of scored questions, which is every question in a full interview.
  const { scoredQuestions, ...metrics } = report.metrics
  assert.equal(scoredQuestions, metrics.questions)
  // It is also older than the visit target: History is now measured against
  // 12 target findings instead of all 28, and the first question about a
  // finding the patient volunteered counts as useful, not as a repeat.
  const { target, targetFound, ...scope } = report.scope
  assert.deepEqual([target, targetFound], [12, 11])
  assert.deepEqual(
    [report.coverage, report.efficiency, report.overall],
    [90, 84, 91],
  )
  assert.deepEqual([metrics.useful, metrics.redundant], [14, 1])
  assert.deepEqual(
    JSON.parse(
      JSON.stringify({
        ...report,
        scope,
        coverage: 56,
        efficiency: 75,
        overall: 67,
        metrics: { ...metrics, useful: 13, redundant: 2 },
      }),
    ),
    record.report,
  )
  // Replaying the stored questions gives the stored answers.
  const state = createPatient(record.state.seed, record.profile)
  for (const [index, turn] of record.turns.entries()) {
    const decision = decide(
      state,
      turn.question,
      record.turns.slice(0, index),
      turn.input === 'opening',
    )
    assert.deepEqual(JSON.parse(JSON.stringify(decision)), turn.decision)
  }
})
