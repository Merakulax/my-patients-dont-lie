import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseHint, coachProgress } from '../src/student/hint'
import { baseModel } from '../src/student/model'
import { TIPS } from '../src/student/tips'

const turn = (
  matches: { id: string; ask: string }[],
  events: string[] = [],
  input = 'typed',
) => ({
  input,
  decision: {
    isQuestion: true,
    matches,
    events: events.map((kind) => ({ kind })),
  },
})
const categories: Record<string, string> = {
  onset: 'hpi',
  meds: 'meds',
  worry: 'ice',
  chest: 'red_flag',
}
const categoryOf = (id: string) => categories[id]

test('coach progress counts questions and the skills they touched', () => {
  const p = coachProgress(
    [
      turn([], ['introduction'], 'opening'),
      turn([{ id: 'onset', ask: 'open' }], ['open_question']),
      turn([{ id: 'meds', ask: 'direct' }]),
      turn([{ id: 'worry', ask: 'none' }]),
    ],
    categoryOf,
  )
  assert.equal(p.questions, 3)
  assert.deepEqual(p.practised, ['complaint', 'background', 'structure'])
})

test('empty-caption turns and the opening do not count', () => {
  const ignored = {
    ...turn([{ id: 'chest', ask: 'direct' }]),
    ignoredInput: 'empty_transcript',
  }
  const p = coachProgress(
    [ignored, turn([], ['introduction'], 'opening')],
    categoryOf,
  )
  assert.equal(p.questions, 0)
  assert.deepEqual(p.practised, [])
})

test('a new student gets a beginner tip for an untouched focus skill', () => {
  const hint = chooseHint(
    baseModel(),
    ['complaint', 'perspective'],
    ['complaint'],
  )
  assert.deepEqual(hint, {
    skill: 'perspective',
    lead: 'New to this? Try this',
    tip: TIPS.perspective[0],
  })
})

test('no hint once every focus skill is touched, unless forced', () => {
  const model = baseModel()
  assert.equal(
    chooseHint(model, ['complaint', 'rapport'], ['complaint', 'rapport']),
    null,
  )
  assert.equal(
    chooseHint(model, ['complaint', 'rapport'], ['complaint', 'rapport'], true)
      ?.skill,
    'complaint',
  )
  assert.equal(chooseHint(model, [], [], true), null)
})

test('a skill that dropped last session comes before the weakest', () => {
  const model = {
    ...baseModel(),
    sessions: 3,
    levels: { ...baseModel().levels, red_flags: 20, perspective: 50 },
    history: [
      {
        sessionId: 's',
        lessonId: 'l',
        at: 0,
        changes: [
          {
            skill: 'perspective' as const,
            before: 60,
            after: 50,
            evidence: 20,
            reasons: [],
          },
        ],
      },
    ],
  }
  const hint = chooseHint(model, ['red_flags', 'perspective'], [])
  assert.equal(hint?.skill, 'perspective')
  assert.equal(hint?.lead, 'Last time this slipped')
  assert.equal(hint?.tip, TIPS.perspective[1])
  // Without the drop the weakest focus skill wins, named by its skill.
  const steady = { ...model, history: [] }
  assert.equal(
    chooseHint(steady, ['red_flags', 'perspective'], [])?.lead,
    'Warning signs',
  )
})
