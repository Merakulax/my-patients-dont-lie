import assert from 'node:assert/strict'
import test from 'node:test'
import { LESSONS, difficultyName } from '../src/components/start/cases'
import { SKILLS, baseModel, type SkillId } from '../src/student/model'
import { recommend } from '../src/student/recommend'
import { TIPS, tipsFor } from '../src/student/tips'

const profile = (
  levels: [number, number, number, number, number, number],
  extra = {},
) => ({
  ...baseModel(),
  sessions: 3,
  levels: Object.fromEntries(SKILLS.map((s, i) => [s.id, levels[i]])) as Record<
    SkillId,
    number
  >,
  ...extra,
})
const rushes = profile([62, 55, 60, 30, 25, 45])
const listener = profile([50, 22, 45, 41, 62, 50])

test('demo profiles get the lessons the design doc states', () => {
  assert.equal(recommend(baseModel(), LESSONS).lesson.lessonId, 'gp-002-full')
  assert.equal(recommend(rushes, LESSONS).lesson.lessonId, 'gp-001-quick')
  assert.equal(recommend(listener, LESSONS).lesson.lessonId, 'gp-003-full')
})

test('target challenge follows sessions and mean level', () => {
  assert.equal(recommend(baseModel(), LESSONS).target, 1)
  assert.equal(recommend(listener, LESSONS).target, 2)
  assert.equal(recommend(profile([80, 80, 80, 80, 80, 80]), LESSONS).target, 3)
})

test('the lesson just played loses 40 points', () => {
  const played = { ...listener, lastLessonId: 'gp-003-full' }
  assert.equal(recommend(played, LESSONS).lesson.lessonId, 'gp-001-quick')
})

test('one lesson is returned as it is; none is an error', () => {
  assert.equal(
    recommend(listener, [LESSONS[3]]).lesson.lessonId,
    'gp-001-quick',
  )
  assert.throws(() => recommend(listener, []))
})

test('ties go to the earlier entry', () => {
  const twin = { ...LESSONS[0], lessonId: 'twin' }
  assert.equal(
    recommend(baseModel(), [LESSONS[0], twin]).lesson.lessonId,
    'gp-002-full',
  )
})

test('reasons only claim "weakest" when it is true', () => {
  assert.equal(
    recommend(baseModel(), LESSONS).reason,
    "A good first visit to practise Exploring the complaint and Patient's perspective.",
  )
  assert.equal(
    recommend(listener, LESSONS).reason,
    "Warning signs and Patient's perspective are your weakest skills.",
  )
  const played = { ...listener, lastLessonId: 'gp-003-full' }
  assert.match(
    recommend(played, LESSONS).reason,
    /^Practises .*room to grow\.$/,
  )
})

test('lessons show no name, diagnosis or personality', () => {
  for (const l of LESSONS) {
    assert.deepEqual(Object.keys(l).sort(), [
      'caseId',
      'challenge',
      'focus',
      'length',
      'lessonId',
      'room',
    ])
    assert.match(l.lessonId, /^gp-\d{3}-(quick|full)$/)
  }
  assert.deepEqual(
    [1, 2, 3].map((c) => difficultyName(c as 1 | 2 | 3)),
    ['Easy', 'Moderate', 'Hard'],
  )
})

test('tips: two per skill, one per focus skill, other tip on variant 1', () => {
  for (const { id } of SKILLS) assert.equal(TIPS[id].length, 2)
  const a = tipsFor(LESSONS[1])
  const b = tipsFor(LESSONS[1], 1)
  assert.deepEqual(
    a.map((t) => t.skill),
    ['complaint', 'structure'],
  )
  assert.notEqual(a[0].tip, b[0].tip)
  assert.notEqual(a[0].tip, a[1].tip)
})

test('tips name no patient, case detail or sex', () => {
  const all = Object.values(TIPS).flat().join(' ').toLowerCase()
  for (const word of ['berger', 'chest', 'pain', 'infarct', 'cardiac'])
    assert.ok(!all.includes(word), word)
  assert.doesNotMatch(all, /\b(he|she|his|her|him|man|woman)\b/)
})
