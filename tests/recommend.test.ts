import assert from 'node:assert/strict'
import test from 'node:test'
import { LESSONS } from '../src/components/start/cases'
import { SKILLS, baseModel, type SkillId } from '../src/student/model'
import { recommend } from '../src/student/recommend'
import { TIPS, tipsFor } from '../src/student/tips'

const listener = {
  ...baseModel(),
  sessions: 3,
  levels: {
    complaint: 48,
    red_flags: 32,
    background: 55,
    perspective: 41,
    rapport: 62,
    structure: 58,
  },
}

test('a new student gets the quick lesson', () => {
  const r = recommend(baseModel(), LESSONS)
  assert.equal(r.lesson.lessonId, 'berger-quick')
  assert.equal(r.target, 1)
})

test('a good listener who misses red flags gets the full lesson', () => {
  const r = recommend(listener, LESSONS)
  assert.equal(r.lesson.lessonId, 'berger-full')
  assert.equal(r.target, 2)
  assert.deepEqual(r.focus, ['red_flags', 'perspective'])
  assert.equal(
    r.reason,
    "Warning signs and Patient's perspective are your two weakest skills here.",
  )
})

test('the lesson just played loses 40 points', () => {
  const played = { ...listener, lastLessonId: 'berger-full' }
  assert.equal(recommend(played, LESSONS).lesson.lessonId, 'berger-quick')
})

test('with one lesson that lesson is returned', () => {
  assert.equal(
    recommend(listener, [LESSONS[0]]).lesson.lessonId,
    'berger-quick',
  )
})

test('ties go to the earlier entry', () => {
  const twin = { ...LESSONS[0], lessonId: 'twin' }
  assert.equal(
    recommend(baseModel(), [LESSONS[0], twin]).lesson.lessonId,
    'berger-quick',
  )
})

test('a strong student targets challenge 3', () => {
  const levels = Object.fromEntries(SKILLS.map((s) => [s.id, 80])) as Record<
    SkillId,
    number
  >
  const strong = { ...baseModel(), sessions: 5, levels }
  assert.equal(recommend(strong, LESSONS).target, 3)
})

test('tips: two per skill, one per focus skill', () => {
  for (const { id } of SKILLS) assert.equal(TIPS[id].length, 2)
  assert.deepEqual(
    tipsFor(LESSONS[1]).map((t) => t.skill),
    ['red_flags', 'perspective'],
  )
})

test('tips name no patient or case detail', () => {
  const all = Object.values(TIPS).flat().join(' ').toLowerCase()
  for (const word of ['berger', 'chest', 'pain', 'infarct', 'cardiac'])
    assert.ok(!all.includes(word), word)
})
