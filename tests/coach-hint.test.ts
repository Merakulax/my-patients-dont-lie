import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseHint, coachState } from '../src/student/hint'
import { baseModel } from '../src/student/model'
import { loadCase } from '../src/engine/case/load'

type Line = { id: string; kind: string }
const turn = (
  matches: { id: string; ask: string }[],
  events: string[] = [],
  input = 'typed',
  lines: Line[] = [],
) => ({
  input,
  decision: {
    isQuestion: true,
    matches,
    lines,
    events: events.map((kind) => ({ kind })),
  },
})
const fact = (
  id: string,
  category: string,
  clinical_weight: number,
  difficulty = 1,
) => ({ id, category, clinical_weight, difficulty, debrief_hint: `Q ${id}?` })
const FACTS = [
  fact('onset', 'hpi', 2),
  fact('meds', 'meds', 2),
  fact('family', 'family', 3, 2),
  fact('smoke', 'social', 3, 1),
  fact('worry', 'ice', 3),
  fact('goal', 'ice', 2),
  fact('rest', 'red_flag', 3),
]

test('coach state counts questions, skills touched and what is still open', () => {
  const s = coachState(
    [
      turn([], [], 'opening', [{ id: 'onset', kind: 'revealed' }]),
      turn([{ id: 'meds', ask: 'direct' }], ['open_question']),
      turn([{ id: 'smoke', ask: 'direct' }]),
      turn([{ id: 'worry', ask: 'none' }]),
    ],
    FACTS,
  )
  assert.equal(s.questions, 3)
  assert.deepEqual(s.practised, ['background', 'structure'])
  // Smoking was asked, so family (same weight, harder) is next.
  assert.deepEqual(s.gaps.background, { kind: 'ask', text: 'Q family?' })
  assert.deepEqual(s.gaps.perspective, { kind: 'ask', text: 'Q worry?' })
  // Onset came in the opening, so the complaint has nothing left.
  assert.equal(s.gaps.complaint, undefined)
  assert.equal(s.gaps.rapport?.kind, 'tip')
  assert.equal(s.gaps.structure, undefined)
})

test('a deflected question still counts as asked; quick scope limits gaps', () => {
  const s = coachState(
    [turn([{ id: 'rest', ask: 'specific' }], ['introduction'])],
    FACTS,
    (id) => id !== 'worry',
  )
  assert.equal(s.gaps.red_flags, undefined)
  assert.deepEqual(s.gaps.perspective, { kind: 'ask', text: 'Q goal?' })
  assert.equal(s.gaps.rapport, undefined)
})

test('rapport asks for empathy only after an ignored emotional clue', () => {
  const s = coachState([turn([], ['introduction', 'ignored_clue'])], FACTS)
  assert.match(s.gaps.rapport!.text, /Name it/)
})

test('the hint never repeats a question already asked', () => {
  const asked = [
    turn([{ id: 'goal', ask: 'direct' }]),
    turn([{ id: 'worry', ask: 'direct' }]),
  ]
  const s = coachState(asked, FACTS)
  assert.equal(s.gaps.perspective, undefined)
  const hint = chooseHint(baseModel(), ['perspective', 'red_flags'], s)
  assert.equal(hint?.skill, 'red_flags')
  assert.equal(hint?.text, 'Q rest?')
  assert.equal(hint?.lead, 'Not asked yet')
  // Nothing open in either focus skill: no hint, unless forced.
  const done = { practised: s.practised, gaps: {} }
  assert.equal(chooseHint(baseModel(), ['perspective'], done), null)
  assert.equal(
    chooseHint(baseModel(), ['perspective'], s, true)?.skill !== 'perspective',
    true,
  )
})

test('an untouched skill comes first, then one that dropped, then the weakest', () => {
  const gaps = {
    red_flags: { kind: 'ask' as const, text: 'Q rest?' },
    perspective: { kind: 'ask' as const, text: 'Q worry?' },
  }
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
  const focus = ['red_flags', 'perspective'] as const
  const hint = chooseHint(model, [...focus], { practised: [], gaps })
  assert.equal(hint?.skill, 'perspective')
  assert.equal(hint?.lead, "Last time patient's perspective slipped")
  assert.equal(
    chooseHint({ ...model, history: [] }, [...focus], { practised: [], gaps })
      ?.lead,
    'Warning signs',
  )
  assert.equal(
    chooseHint(model, [...focus], { practised: ['perspective'], gaps })?.skill,
    'red_flags',
  )
})

test('hidden facts and follow-ups are never suggested', () => {
  const s = coachState(
    [],
    [
      {
        ...fact('secret', 'ice', 3, 4),
        debrief_hint: 'What worries you about the band?',
      },
      {
        ...fact('smoke', 'social', 3, 3),
        debrief_hint: "Follow up 'now and then': how many?",
      },
      fact('job', 'social', 1),
    ],
  )
  assert.equal(s.gaps.perspective, undefined)
  assert.deepEqual(s.gaps.background, { kind: 'ask', text: 'Q job?' })
})

test('every fact in every case has a debrief question the hint can use', () => {
  for (const id of ['gp-001', 'gp-002', 'gp-003', 'gp-004']) {
    const c = loadCase(id)
    const s = coachState([], [...c.byId.values()])
    for (const skill of [
      'complaint',
      'red_flags',
      'background',
      'perspective',
    ] as const)
      assert.equal(s.gaps[skill]?.kind, 'ask', `${id} ${skill}`)
  }
})
