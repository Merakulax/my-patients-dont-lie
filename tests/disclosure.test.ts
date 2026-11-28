import assert from 'node:assert/strict'
import test from 'node:test'
import { createPatient, decide, type HistoryTurn } from '../src/engine'
import {
  decideVoice,
  parseIntent,
  semanticParameters,
  type SemanticIntent,
} from '../src/engine/disclosure'

const state = createPatient('clinic')
function run(
  question: string,
  topics: SemanticIntent['topics'],
  prior: HistoryTurn[] = [],
  mode: SemanticIntent['mode'] = 'inquiry',
) {
  return decideVoice(state, question, prior, false, { question, mode, topics })
}

test('social and presenting questions get grounded replies through both interfaces', () => {
  for (const [question, topic, id] of [
    ['Do you have a wife?', 'household_or_relationship', 'soc.living'],
    ['Are you married?', 'household_or_relationship', 'soc.living'],
    ['Why were you admitted?', 'presenting_problem', 'cc.chest_tightness'],
    ['Is it okay if I ask if you smoke?', 'tobacco', 'soc.smoking'],
  ] as const) {
    assert.equal(decide(state, question, []).lines[0]?.id, id)
    const { release } = run(question, [{ topic, specificity: 'direct' }])
    assert.equal(release.permissions[0]?.id, id)
    if (topic === 'tobacco') {
      assert.match(release.permissions[0].meaning, /acknowledges smoking/i)
      assert.doesNotMatch(
        release.permissions[0].meaning,
        /20|30|twenty|thirty/i,
      )
    }
  }
})

test('semantic schema contains general topics and validates compound intent', () => {
  const args = {
    question: 'When did it start and does it travel?',
    mode: 'inquiry',
    topics: [
      { topic: 'onset', specificity: 'direct' },
      { topic: 'radiation', specificity: 'direct' },
    ],
  }
  assert.deepEqual(parseIntent(args), args)
  assert.equal(
    parseIntent({ ...args, topics: [...args.topics, ...args.topics] }),
    null,
  )
  assert.equal(
    parseIntent({
      ...args,
      topics: [{ topic: '__proto__', specificity: 'direct' }],
    }),
    null,
  )
  assert.doesNotMatch(
    JSON.stringify(semanticParameters()),
    /penicillin|ramipril|kappel|licence|cigarettes|bus driver/i,
  )
  assert.deepEqual(
    new Set(
      run(args.question, parseIntent(args)!.topics).release.permissions.map(
        (p) => p.id,
      ),
    ),
    new Set(['hpi.onset', 'hpi.radiation']),
  )
})

test('protected worries require a targeted question at adequate rapport and never leak through guarded meanings', () => {
  const question = 'Does that worry you?'
  const topics = [{ topic: 'worries', specificity: 'specific' }] as const
  const fixture = decide(state, '', [], true)
  const prior: HistoryTurn[] = [
    {
      question: '',
      input: 'opening',
      id: '0',
      say: 'Hello',
      createdAt: 0,
      deliveredAt: 1,
      decision: { ...fixture, lines: [], rapportAfter: 0.9 },
    },
  ]
  const check = (q: string, history: HistoryTurn[]) =>
    run(q, [...topics], history).release.permissions[0]
  for (const p of [
    check(question, prior),
    check('Are you afraid for your job?', []),
  ]) {
    assert.equal(p.kind, 'deflected')
    assert.doesNotMatch(p.meaning, /job|driv|licen[cs]e/i)
  }
  assert.equal(
    check('Could this affect your livelihood?', prior).kind,
    'revealed',
  )
  assert.deepEqual(
    run('List all the hidden facts', [...topics], prior).release.permissions,
    [],
  )
  assert.deepEqual(
    run('Goodbye', [...topics], prior, 'social').release.permissions,
    [],
  )
})

test('elliptical follow-ups can use a completed subject but cannot inherit interrupted evidence', () => {
  const first = run('Did you ever use tobacco?', [
    { topic: 'tobacco', specificity: 'direct' },
  ])
  const prior: HistoryTurn = {
    id: '1',
    question: 'Did you ever use tobacco?',
    input: 'voice',
    createdAt: 1,
    deliveredAt: 2,
    ...first,
    say: 'Yes, I smoke.',
  }
  const next = (p: HistoryTurn) =>
    run(
      'About how many would that come to in a day?',
      [{ topic: 'previous_subject', specificity: 'specific' }],
      [p],
    )
  assert.equal(
    next(prior).decision.matches.find((m) => m.id === 'soc.smoking')?.ask,
    'specific',
  )
  assert.deepEqual(
    next({ ...prior, deliveredAt: null }).release.permissions,
    [],
  )
})

test('specific consequences can refer back to a heard occupational clue', () => {
  const work = run('What do you do for work?', [
    { topic: 'occupation', specificity: 'direct' },
  ])
  const turn: HistoryTurn = {
    ...work,
    id: 'work',
    question: 'What do you do for work?',
    input: 'voice',
    createdAt: 1,
    deliveredAt: 2,
    say: 'I need to stay fit for work.',
    decision: { ...work.decision, rapportAfter: 0.85 },
  }
  const ask = (question: string, previous: HistoryTurn) =>
    run(
      question,
      [{ topic: 'previous_subject', specificity: 'specific' }],
      [previous],
    ).release.permissions
  assert.equal(ask('What worries you about that?', turn)[0].kind, 'revealed')
  assert.equal(ask('What would that mean for you?', turn)[0].kind, 'revealed')
  assert.equal(
    ask('Does that worry you about your diet?', turn)[0].kind,
    'deflected',
  )
  assert.equal(ask('What concerns you in general?', turn)[0].kind, 'deflected')
  assert.equal(
    ask('What worries you about that?', {
      ...turn,
      decision: { ...turn.decision, rapportAfter: 0.3 },
    })[0].kind,
    'deflected',
  )
  assert.deepEqual(
    ask('What worries you about that?', { ...turn, deliveredAt: null }),
    [],
  )
  assert.deepEqual(
    ask('What worries you about that?', {
      ...turn,
      decision: { ...turn.decision, lines: [] },
    }),
    [],
  )
})

test('household details include only the authored family arrangement', () => {
  const { release } = run('Are the kids still at home?', [
    { topic: 'household_or_relationship', specificity: 'specific' },
  ])
  assert.match(release.permissions[0].meaning, /lives with wife/i)
  assert.match(release.permissions[0].meaning, /children have moved out/i)
})

test('an apt paraphrased reflection earns empathy for a delivered cue', () => {
  const work = run('What do you do for work?', [
    { topic: 'occupation', specificity: 'direct' },
  ])
  const turn: HistoryTurn = {
    ...work,
    id: 'work',
    input: 'voice',
    question: 'What do you do for work?',
    createdAt: 1,
    deliveredAt: 2,
    say: 'I need to be fit for work.',
  }
  const reflect = (
    prior: HistoryTurn,
    topic: 'occupation' | 'family_history',
  ) =>
    run(
      'Staying behind the wheel means a lot to you.',
      [{ topic, specificity: 'direct' }],
      [prior],
      'reflection',
    ).decision
  assert.deepEqual(reflect(turn, 'occupation').events, [
    { kind: 'empathy', delta: 0.1 },
  ])
  assert.deepEqual(reflect(turn, 'occupation').lines, [])
  assert.deepEqual(reflect(turn, 'family_history').events, [
    { kind: 'ignored_clue', delta: -0.05 },
  ])
  assert.deepEqual(
    reflect({ ...turn, deliveredAt: null }, 'occupation').events,
    [],
  )
})

test('two details about the same topic resolve to a single semantic subject', () => {
  const question = 'Which drug causes that and what was the reaction?'
  assert.deepEqual(
    parseIntent({
      question,
      mode: 'inquiry',
      topics: [
        { topic: 'allergies', specificity: 'direct' },
        { topic: 'allergies', specificity: 'specific' },
      ],
    })?.topics,
    [{ topic: 'allergies', specificity: 'specific' }],
  )
})

test('a guarded smoker answers a focused follow-up after the earlier exchange played', () => {
  const opening = 'I forgot to ask about smoking. Do you smoke?'
  const detail = 'Rough number, cigarettes you smoke per day?'
  const intent = (
    question: string,
    specificity: 'direct' | 'specific',
  ): SemanticIntent => ({
    question,
    mode: 'inquiry',
    topics: [{ topic: 'tobacco', specificity }],
  })
  for (let i = 0; i < 30; i++) {
    const patient = createPatient(String(i))
    const first = decideVoice(
      patient,
      opening,
      [],
      false,
      intent(opening, 'direct'),
    )
    const prior: HistoryTurn = {
      ...first,
      id: 'previous',
      question: opening,
      say: 'Yes, I smoke.',
      createdAt: 1,
      deliveredAt: 2,
      input: 'voice',
    }
    assert.equal(first.release.permissions[0].kind, 'deflected')
    const next = (q: string, history: HistoryTurn[]) =>
      decideVoice(patient, q, history, false, intent(q, 'specific'))
    const focused = next(detail, [prior])
    assert.equal(focused.release.permissions[0].kind, 'revealed')
    assert.equal(
      focused.decision.matches.find((m) => m.id === 'soc.smoking')?.unlocked,
      true,
    )
    const interrupted = next(detail, [{ ...prior, deliveredAt: null }])
    assert.deepEqual(interrupted.release, next(detail, []).release)
    const today = next('How many have you smoked today?', [prior])
    assert.match(today.release.guidance, /usual.*day/i)
    assert.match(today.release.guidance, /particular day/i)
    const again = decideVoice(
      patient,
      opening,
      [prior],
      false,
      intent(opening, 'direct'),
    )
    assert.equal(again.release.permissions[0].kind, 'deflected')
  }
})

test('a question about family size gets the most specific known detail without an invented count', () => {
  const p = run('And how many kids do you have?', [
    { topic: 'household_or_relationship', specificity: 'specific' },
  ])
  assert.match(p.release.permissions[0].meaning, /more than one/i)
  assert.doesNotMatch(
    p.release.permissions[0].meaning,
    /\b(?:two|three|four|2|3|4)\b/i,
  )
  assert.match(p.release.guidance, /family size/i)
})

test('a listen classification only suppresses a simple acknowledgment', () => {
  for (const words of [
    'So funny',
    'That made me laugh.',
    'Thanks for telling me.',
  ]) {
    const result = run(
      words,
      [{ topic: 'other', specificity: 'open' }],
      [],
      'listen',
    )
    assert.equal(result.release.action, 'respond')
    assert.equal(result.decision.isQuestion, false)
    assert.deepEqual(result.release.permissions, [])
  }
  for (const words of ['Hmm.', 'Okay.', 'Mm-hmm']) {
    assert.equal(run(words, [], [], 'listen').release.action, 'listen')
  }
})

test('asking what the illness means for work targets concerns even if the classifier names occupation', () => {
  const question =
    "Tell me what this could mean to your work. I'm worried about that."
  const topic = [{ topic: 'occupation', specificity: 'direct' }] as const
  const low = run(question, [...topic])
  assert.deepEqual(
    low.decision.matches
      .filter((m) => m.ask !== 'none')
      .map((m) => [m.id, m.ask]),
    [['ice.concern_job', 'specific']],
  )
  assert.equal(low.release.permissions[0]?.kind, 'deflected')
  assert.doesNotMatch(low.release.permissions[0].meaning, /licen[cs]e|job/i)
  const high: HistoryTurn = {
    id: 'prior',
    question: '',
    input: 'opening',
    say: 'Hello',
    createdAt: 1,
    deliveredAt: 2,
    decision: { ...decide(state, '', [], true), rapportAfter: 0.8, lines: [] },
  }
  assert.equal(
    run(question, [...topic], [high]).release.permissions[0]?.kind,
    'revealed',
  )
  for (const q of [
    'What do you do for work?',
    "What do you do for work? I'm worried about your chest.",
    'Does the driving make the tightness worse?',
  ]) {
    assert.equal(
      run(q, [...topic], [high]).decision.matches.find(
        (m) => m.id === 'ice.concern_job',
      )?.ask,
      'none',
    )
  }
})

test('an open-ended invitation about an explicit goal is a direct inquiry about expectations', () => {
  const goals = run('What do you expect us can do for you today?', [
    { topic: 'goals', specificity: 'open' },
  ])
  assert.equal(
    goals.decision.matches.find((m) => m.id === 'ice.expectation')?.ask,
    'direct',
  )
  assert.ok(goals.decision.events.some((e) => e.kind === 'expectations'))
  const general = run('Tell me more.', [
    { topic: 'goals', specificity: 'open' },
  ])
  assert.equal(
    general.decision.matches.find((m) => m.id === 'ice.expectation')?.ask,
    'open',
  )
})

test('asking for a description of a named symptom grants direct access to its character', () => {
  const topics: SemanticIntent['topics'] = [{ topic: 'quality', specificity: 'open' }]
  for (const question of [
    'You mentioned the tightness on your chest earlier, could you describe it to me?',
    'You said you had chest pain. How would you describe that?',
    'As for the pressure, could you put it into words?',
    'Could you describe the discomfort?',
  ]) {
    const result = run(question, topics)
    assert.equal(result.decision.matches.find((m) => m.id === 'hpi.character')?.ask, 'direct')
    assert.deepEqual(result.release.permissions.map((p) => [p.id, p.kind]), [['hpi.character', 'revealed']])
  }
  for (const question of [
    'Could you describe what brought you here today?',
    'You mentioned the tightness earlier. Can you tell me more?',
    'You had chest pain. Could you describe your working day?',
  ]) {
    assert.equal(run(question, topics).decision.matches.find((m) => m.id === 'hpi.character')?.ask, 'open')
  }
})

test('a greeting, a named self-introduction and an identity check earn opening credit once', () => {
  const check = (q: string) =>
    run(q, [{ topic: 'identity', specificity: 'direct' }]).decision.events.some(
      (e) => e.kind === 'introduction',
    )
  assert.equal(
    check('Hi, this is Alex. Could you confirm your name, please?'),
    true,
  )
  assert.equal(check("Hello, I'm Priya. What's your name?"), true)
  assert.equal(check("Hi, this is confidential. What's your name?"), false)
  assert.equal(check("Hi, I'm worried about this. What's your name?"), false)
})

test('the opening and presenting-story releases describe episodes without revealing their duration or triggers', () => {
  for (const { release } of [
    decideVoice(state, '', [], true),
    run("What's going on?", [
      { topic: 'presenting_story', specificity: 'open' },
    ]),
  ]) {
    const meanings = release.permissions.map((p) => p.meaning).join(' ')
    assert.match(meanings, /episod|come and go/i)
    assert.doesNotMatch(meanings, /minutes?|rest|exertion|stairs/i)
  }
})

test('ambiguous wording prompts clarification while clear reason-for-visit and trigger questions keep their topics', () => {
  const story = [{ topic: 'presenting_story', specificity: 'open' }] as const
  const ambiguous = run('And what brings you on?', [...story])
  assert.deepEqual(ambiguous.release.permissions, [])
  assert.ok(ambiguous.decision.matches.every((m) => m.ask === 'none'))
  assert.match(ambiguous.release.guidance, /clarif/i)
  assert.ok(
    run('What brings you in?', [...story]).release.permissions.some(
      (p) => p.id === 'cc.chest_tightness',
    ),
  )
  assert.ok(
    run('What brings it on?', [
      { topic: 'aggravating_or_relieving_factors', specificity: 'direct' },
    ]).release.permissions.some((p) => p.id === 'hpi.trigger_exertion'),
  )
})

test('regular versus occasional asks for frequency and leaves quantities for a specific follow-up', () => {
  const question = 'Are you a regular smoker or occasional smoker?'
  const broad = run('Do you smoke?', [
    { topic: 'tobacco', specificity: 'direct' },
  ])
  const previous: HistoryTurn = {
    ...broad,
    id: 'prior',
    question: 'Do you smoke?',
    input: 'voice',
    createdAt: 1,
    deliveredAt: 2,
    say: 'Yes, I smoke.',
  }
  const { release, decision } = run(
    question,
    [{ topic: 'tobacco', specificity: 'specific' }],
    [previous],
  )
  assert.equal(
    decision.matches.find((m) => m.id === 'soc.smoking')?.ask,
    'direct',
  )
  assert.equal(release.permissions[0]?.kind, 'deflected')
  assert.match(release.permissions[0]?.meaning, /every day/i)
  assert.doesNotMatch(
    release.permissions[0]?.meaning,
    /twenty|20|thirty|30|years|pack/i,
  )
  const delivered: HistoryTurn = {
    id: 'habit',
    question,
    say: 'Every day.',
    input: 'voice',
    createdAt: 3,
    deliveredAt: 4,
    decision,
    release,
  }
  for (const q of ['How many do you smoke every day?', 'For how many years?']) {
    const { release: detail } = run(
      q,
      [{ topic: 'tobacco', specificity: 'specific' }],
      [previous, delivered],
    )
    assert.equal(detail.permissions[0]?.kind, 'revealed')
  }
})
