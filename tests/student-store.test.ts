import test from 'node:test'
import assert from 'node:assert/strict'
import { parseStudent } from '../src/client/use-student'
import { baseModel, SKILLS } from '../src/student/model'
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

test('the profiles match the design doc and cover every skill', () => {
  const byId = Object.fromEntries(PROFILES.map((p) => [p.id, p.levels]))
  assert.deepEqual(byId['new'], baseModel().levels)
  assert.deepEqual(byId['rushes'], {
    complaint: 72,
    red_flags: 65,
    background: 70,
    perspective: 35,
    rapport: 30,
    structure: 55,
  })
  assert.deepEqual(byId['misses-red-flags'], {
    complaint: 48,
    red_flags: 32,
    background: 55,
    perspective: 41,
    rapport: 62,
    structure: 58,
  })
  for (const p of PROFILES)
    for (const s of SKILLS)
      assert.ok(p.levels[s.id] >= 0 && p.levels[s.id] <= 100)
  assert.equal(profileModel(PROFILES[1]).sessions, 0)
})
