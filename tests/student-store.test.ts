import test from 'node:test'
import assert from 'node:assert/strict'
import { parseStudent } from '../src/client/use-student'
import { baseModel, SKILLS } from '../src/student/model'
import { targetChallenge } from '../src/student/recommend'
import { PROFILES, profileModel } from '../src/student/profiles'

test('a missing, broken or wrong-shaped stored value gives the base model', () => {
  for (const raw of [
    null,
    '',
    '{not json',
    '[]',
    '{"version":2,"levels":{}}',
    '{"version":1,"levels":{"complaint":"high"}}',
    '{"version":1}',
  ])
    assert.deepEqual(parseStudent(raw), baseModel(), String(raw))
})

test('a valid stored model round-trips and clamps levels', () => {
  const m = profileModel(PROFILES[1])
  m.sessions = 2
  assert.deepEqual(parseStudent(JSON.stringify(m)), m)
  m.levels.rapport = 250
  assert.equal(parseStudent(JSON.stringify(m)).levels.rapport, 100)
})

test('stored history with a malformed change is dropped', () => {
  const m = profileModel(PROFILES[1])
  const good = {
    sessionId: 'a',
    lessonId: 'gp-001-full',
    at: 1,
    changes: [
      { skill: 'rapport', before: 30, after: 40, evidence: 60, reasons: [] },
    ],
  }
  const bad = {
    ...good,
    sessionId: 'b',
    changes: [{ skill: 'rapport', before: 30, after: 40, evidence: 60 }],
  }
  m.history = [good, bad] as never
  assert.deepEqual(
    parseStudent(JSON.stringify(m)).history.map((h) => h.sessionId),
    ['a'],
  )
  m.history = Array.from({ length: 15 }, (_, n) => ({
    ...good,
    sessionId: 's' + n,
  })) as never
  assert.equal(parseStudent(JSON.stringify(m)).history.length, 10)
})

test('the profiles match the design doc and cover every skill', () => {
  const byId = Object.fromEntries(PROFILES.map((p) => [p.id, p]))
  assert.deepEqual(byId['new'].levels, baseModel().levels)
  assert.equal(byId['new'].sessions, 0)
  assert.deepEqual(byId['rushes'].levels, {
    complaint: 62,
    red_flags: 55,
    background: 60,
    perspective: 30,
    rapport: 25,
    structure: 45,
  })
  assert.deepEqual(byId['misses-warning-signs'].levels, {
    complaint: 50,
    red_flags: 22,
    background: 45,
    perspective: 41,
    rapport: 62,
    structure: 50,
  })
  assert.deepEqual(
    PROFILES.map((p) => p.name),
    [
      'New student',
      'Knows the facts, rushes the patient',
      'Good listener, misses warning signs',
    ],
  )
  for (const p of PROFILES)
    for (const s of SKILLS)
      assert.ok(p.levels[s.id] >= 0 && p.levels[s.id] <= 100)
})

test('experienced profiles count as played sessions, so lessons are not all easy', () => {
  assert.equal(profileModel(PROFILES[0]).sessions, 0)
  for (const p of PROFILES.slice(1)) {
    const m = profileModel(p)
    assert.ok(m.sessions > 0)
    assert.ok(targetChallenge(m) >= 2, p.name)
  }
})
