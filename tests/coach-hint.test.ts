import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseHint, coachState } from '../src/student/hint'
import { COACH_QUESTIONS } from '../src/student/coach-questions'
import { baseModel } from '../src/student/model'
import { loadCase } from '../src/engine/case/load'
import { createPatient, decide, type HistoryTurn } from '../src/engine'

// A real text conversation through the engine, every answer delivered.
function talk(caseId: string, questions: string[], seed = 'coach') {
  const state = createPatient(seed, caseId)
  const turns: HistoryTurn[] = []
  const say = (question: string, input: HistoryTurn['input']) => {
    const decision = decide(state, question, turns, input === 'opening')
    turns.push({
      id: String(turns.length),
      question,
      say: decision.say,
      createdAt: turns.length,
      deliveredAt: turns.length,
      decision,
      input,
    })
  }
  say('', 'opening')
  for (const q of questions) say(q, 'typed')
  const c = loadCase(caseId)
  return coachState(turns, [...c.byId.values()])
}

test('an open question does not cover a whole category', () => {
  const s = talk('gp-002', ['What brought you in today?'])
  assert.equal(s.questions, 1)
  assert.equal(s.gaps.complaint?.kind, 'ask')
  assert.equal(s.gaps.structure, undefined)
})

test('a question already asked is never suggested again', () => {
  const asked = [
    'Do you smoke, or have you smoked in the past?',
    'Which medicines do you take?',
    'Does anything run in your family?',
  ]
  const s = talk('gp-001', asked)
  for (const gap of Object.values(s.gaps))
    assert.ok(!asked.includes(gap!.text), gap!.text)
  // Work and home are still open, so background still has a suggestion.
  assert.equal(s.gaps.background?.kind, 'ask')
})

test('the hint for gp-001 never spoils the smoking history', () => {
  const s = talk('gp-001', [
    'Can you tell me more about the chest pain?',
    'When did it start?',
    'Does it get worse when you walk?',
  ])
  const hint = chooseHint(baseModel(), ['background', 'rapport'], s)
  assert.equal(hint?.skill, 'background')
  assert.equal(hint?.lead, 'Not asked yet')
  assert.ok(!/cigarette|how many/i.test(hint!.text), hint!.text)
})

test('greeting and name-check count as an introduction', () => {
  const s = talk('gp-001', [
    'Hello, I am Dr. Weber, one of the doctors. Can you confirm your name for me?',
  ])
  assert.equal(s.gaps.rapport, undefined)
  assert.ok(s.practised.includes('rapport'))
  const plain = talk('gp-001', ['How are you?'])
  assert.match(plain.gaps.rapport!.text, /check their name/)
})

test('undelivered turns are not counted as answered questions', () => {
  const c = loadCase('gp-001')
  const turn = (deliveredAt: number | null) => ({
    input: 'voice',
    deliveredAt,
    decision: {
      isQuestion: true,
      matches: [],
      lines: [],
      events: [],
    },
  })
  const s = coachState([turn(1), turn(2), turn(null)], [...c.byId.values()])
  assert.equal(s.questions, 2)
})

test('voice audit evidence covers a fact before its lines arrive', () => {
  const c = loadCase('gp-001')
  const facts = [...c.byId.values()]
  const smoking = facts.find((f) => f.topic === 'tobacco')!
  const s = coachState(
    [
      {
        input: 'voice',
        deliveredAt: 1,
        audit: {
          supported: facts
            .filter((f) => f.category !== 'social' || f.id === smoking.id)
            .map((f) => ({ id: f.id })),
        },
        decision: { isQuestion: true, matches: [], lines: [], events: [] },
      },
    ],
    facts,
  )
  assert.notEqual(s.gaps.background?.text, COACH_QUESTIONS.tobacco)
  assert.equal(s.gaps.red_flags, undefined)
})

test('an empathy tip only while the last answer carries a feeling', () => {
  const facts = [...loadCase('gp-001').byId.values()]
  const turn = (
    lines: { id: string; kind: string }[],
    events: string[] = [],
  ) => ({
    input: 'typed',
    deliveredAt: 1,
    decision: {
      isQuestion: true,
      matches: [],
      lines,
      events: events.map((kind) => ({ kind })),
    },
  })
  const now = coachState(
    [turn([], ['introduction']), turn([{ id: 'x', kind: 'clue' }])],
    facts,
  )
  assert.match(now.gaps.rapport!.text, /showed a feeling/)
  const later = coachState(
    [
      turn([], ['introduction']),
      turn([{ id: 'x', kind: 'clue' }]),
      turn([], ['ignored_clue']),
    ],
    facts,
  )
  assert.equal(later.gaps.rapport, undefined)
})

test('a quick lesson only suggests facts in its scope', () => {
  const c = loadCase('gp-001')
  const scope = new Set(c.quick!.fact_ids)
  const s = coachState([], [...c.byId.values()], (id) => scope.has(id))
  for (const f of [...c.byId.values()].filter((f) => !scope.has(f.id)))
    if (COACH_QUESTIONS[f.topic])
      for (const gap of Object.values(s.gaps))
        if (gap!.text === COACH_QUESTIONS[f.topic])
          assert.ok(
            [...c.byId.values()].some(
              (g) => scope.has(g.id) && COACH_QUESTIONS[g.topic] === gap!.text,
            ),
          )
})

test('the skill order: untouched first, then dropped, then weakest', () => {
  const gaps = {
    red_flags: { kind: 'ask' as const, text: 'A?' },
    perspective: { kind: 'ask' as const, text: 'B?' },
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
  const focus = ['red_flags', 'perspective'] as ('red_flags' | 'perspective')[]
  const hint = chooseHint(model, focus, { practised: [], gaps })
  assert.equal(hint?.skill, 'perspective')
  assert.equal(hint?.lead, 'Slipped last time')
  assert.equal(
    chooseHint({ ...model, history: [] }, focus, { practised: [], gaps })
      ?.skill,
    'red_flags',
  )
  assert.equal(
    chooseHint(model, focus, { practised: ['perspective'], gaps })?.skill,
    'red_flags',
  )
  assert.equal(chooseHint(model, focus, { practised: [], gaps: {} }), null)
  assert.equal(
    chooseHint(
      model,
      focus,
      { practised: [], gaps: { structure: gaps.red_flags } },
      true,
    )?.skill,
    'structure',
  )
})

test('every topic of every case has a coach question or is marked as a follow-up', () => {
  for (const id of ['gp-001', 'gp-002', 'gp-003', 'gp-004']) {
    const c = loadCase(id)
    for (const f of c.byId.values())
      assert.ok(f.topic in COACH_QUESTIONS, `${id} ${f.id}: topic ${f.topic}`)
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
