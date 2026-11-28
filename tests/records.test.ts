import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  authorize,
  addTurn,
  confirm,
  createSession,
  exportRecord,
  finish,
  readSession,
  save,
  snapshot,
} from '../src/server/records'
import { evaluate } from '../src/scoring'

test('a private session freezes once, survives reload and regrades from its export', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-record-'))
  const { s, token } = createSession('text')
  assert.doesNotThrow(() => authorize(s, token))
  assert.throws(() => authorize(s, 'another-session'))
  assert.throws(() => exportRecord(s))
  assert.equal(JSON.stringify(snapshot(s)).includes('soc.smoking'), false)
  const first = addTurn(s, 'ask-1', 'Any allergies?', 'typed')
  const retry = addTurn(s, 'ask-1', 'Any allergies?', 'typed')
  assert.equal(retry, first)
  confirm(s, first)
  addTurn(s, 'ask-2', 'Do you drink?', 'typed')
  save(s)
  const loaded = readSession(s.id)
  finish(loaded)
  const stored = readSession(s.id)
  const exported = exportRecord(stored)
  assert.equal(Object.hasOwn(exported, 'authHash'), false)
  assert.equal(stored.turns[2].status, 'interrupted')
  assert.equal(stored.turns[2].deliveredAt, null)
  const grading = evaluate(
    exported.turns,
    exported.startedAt,
    exported.endedAt!,
  )
  assert.deepEqual(grading, exported.report)
  finish(stored)
  assert.deepEqual(exportRecord(stored), exported)
  assert.throws(() => addTurn(stored, 'late', 'Anything else?', 'typed'))
})

test('the patient identity is shown only after a delivered turn has disclosed it', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-identity-'))
  const { s } = createSession('text')
  assert.deepEqual(snapshot(s).patient, { name: null, age: null })
  const turn = addTurn(s, 'who', 'Can you confirm your name and age?', 'typed')
  assert.equal(
    turn.decision.lines.some(
      (l) => l.id === 'id.name_age' && l.kind === 'revealed',
    ),
    true,
  )
  assert.deepEqual(snapshot(s).patient, { name: null, age: null })
  confirm(s, turn)
  assert.deepEqual(snapshot(s).patient, { name: 'Thomas Berger', age: 56 })

  const unasked = createSession('text').s
  finish(unasked)
  assert.deepEqual(snapshot(unasked).patient, {
    name: 'Thomas Berger',
    age: 56,
  })
})

test('in voice mode each verified part of the identity claim reveals its own detail', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-identity-'))
  const { s } = createSession('voice')
  const turn = addTurn(s, 'who', 'What is your name?', 'voice')
  turn.say = turn.outputTranscript = "I'm Thomas Berger."
  turn.audit = {
    status: 'verified',
    model: 'test',
    deviations: [],
    supported: [{ id: 'id.name_age', part: 0, quote: 'Thomas Berger' }],
  }
  assert.deepEqual(snapshot(s).patient, { name: null, age: null })
  confirm(s, turn)
  assert.deepEqual(snapshot(s).patient, { name: 'Thomas Berger', age: null })
  // A supported quote only counts when the patient actually said it.
  turn.audit.supported.push({ id: 'id.name_age', part: 1, quote: '56' })
  assert.deepEqual(snapshot(s).patient, { name: 'Thomas Berger', age: null })
  turn.say = "I'm Thomas Berger, 56."
  assert.deepEqual(snapshot(s).patient, { name: 'Thomas Berger', age: 56 })
})
