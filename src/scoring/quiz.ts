import type { PatientCase } from '../engine'
import type { Debrief } from './index'

// The optional five-question quiz after an interview (#62). Every question is
// built from the frozen report and the case file, so it never asks about a
// finding the student has not heard, and the same session always gets the
// same quiz.

export const QUIZ_LENGTH = 5
// A finished quiz is a bonus on top of the interview score: each right answer
// adds this many points, so the quiz can raise the score but never lower it.
export const QUIZ_POINTS = 2

export type QuizKind = 'symptoms' | 'strategy'
export type QuizQuestion = {
  id: string
  kind: QuizKind
  // A line the patient said, shown above the question.
  quote?: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
}
export type QuizState = {
  status: 'open' | 'done' | 'skipped'
  choices: (number | null)[]
}
// What the browser sees. The right answer and the explanation of a question
// arrive only once the student has answered it.
export type QuizView = {
  status: QuizState['status']
  questions: (Omit<QuizQuestion, 'answer' | 'explanation'> & {
    choice: number | null
    answer?: number
    explanation?: string
  })[]
  correct: number
  total: number
  // Present once the quiz is finished.
  result?: QuizResult
}
export type QuizResult = {
  conversation: number
  // Points the quiz added, 0 to QUIZ_POINTS * total.
  bonus: number
  overall: number
}
export type HeardClue = { factId: string; text: string }

type Fact = Debrief['facts'][number]

// A seeded shuffle, so a reload shows the options in the same order.
function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
function shuffle(seed: string, correct: string, wrong: string[]) {
  let state = hash(seed) || 1
  const next = () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
  const options = [correct, ...wrong]
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[options[i], options[j]] = [options[j], options[i]]
  }
  return { options, answer: options.indexOf(correct) }
}

const byImportance = (a: Fact, b: Fact) =>
  Number(b.critical) - Number(a.critical) || b.weight - a.weight

const unique = (values: string[]) => [...new Set(values)]
const sentence = (text: string) => text.trim().replace(/\.?$/, '.')

export function buildQuiz(
  report: Debrief,
  patientCase: PatientCase,
  seed: string,
  clues: HeardClue[] = [],
  mode: 'text' | 'voice' = 'text',
): QuizQuestion[] {
  const first = patientCase.firstName
  const { subject } = patientCase.pronouns
  const order = new Map(patientCase.facts.map((f, i) => [f.id, i]))
  const inCaseOrder = (a: Fact, b: Fact) =>
    (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
  const heard = [...report.facts, ...report.alsoFound]
    .filter((f) => f.revealedAt !== null)
    .sort(inCaseOrder)
  const said = mode === 'voice' ? 'said something like' : 'said'
  const make = (
    id: string,
    kind: QuizKind,
    prompt: string,
    correct: string,
    wrong: string[],
    explanation: string,
    quote?: string,
  ): QuizQuestion => ({
    id,
    kind,
    ...(quote ? { quote } : {}),
    prompt,
    ...shuffle(seed + ':' + id, correct, wrong),
    explanation,
  })

  // What the patient told the student, most important first.
  const symptoms = heard
    .filter((f) => patientCase.byId.get(f.id)?.quiz)
    .sort(byImportance)
    .map((f) => {
      const fact = patientCase.byId.get(f.id)!
      const item = fact.quiz!
      // A voice answer can reach a finding over several turns. Quote every
      // part, so "Once a day." does not stand in for the whole medication.
      const parts = unique(
        [...(f.sources ?? [])]
          .sort((a, b) => a.part - b.part)
          .map((c) => c.quote.trim())
          .filter(Boolean),
      )
      const words = parts.length
        ? parts.join(' … ')
        : (f.patientWords ?? fact.complete_wording ?? fact.patient_says)
      return make(
        'symptoms:' + f.id,
        'symptoms',
        item.question,
        item.answer,
        item.wrong,
        `${first} ${said}: “${words}”`,
      )
    })

  // How the student could have run the interview.
  const strategy: QuizQuestion[] = []
  const guarded = report.facts
    .filter(
      (f) =>
        ['deflection_accepted', 'smoking_acknowledged'].includes(f.status) &&
        f.patientWords,
    )
    .sort(byImportance)[0]
  // Only findings the student never reached. A question that was right but
  // came too early for trust, or a half-told finding, is not "missed".
  const missed = report.facts
    .filter((f) => f.status === 'missed' && f.id !== guarded?.id)
    .sort(byImportance)
  const filler = [
    'So it’s nothing serious, then?',
    'Shall we stop there for today?',
    'Can you say that again?',
  ]
  const nextQuestion = (f: Fact, n: number) => {
    const already = unique(heard.map((h) => h.hint)).filter((h) => h !== f.hint)
    const wrong = unique([...already.slice(0, 3), ...filler])
      .filter((h) => h !== f.hint)
      .slice(0, 3)
    return make(
      'next:' + f.id,
      'strategy',
      [
        `Which question would most likely have told you something new about ${first}?`,
        `Which other question would have opened something you did not hear from ${first}?`,
        `One more: which question would have brought out yet another finding from ${first}?`,
      ][n],
      f.hint,
      wrong,
      `This one opens a finding you did not reach: ${sentence(f.truth)} The others would only repeat what you had heard or close the conversation down.`,
    )
  }
  if (missed[0]) strategy.push(nextQuestion(missed[0], 0))
  if (guarded)
    strategy.push(
      make(
        'guarded:' + guarded.id,
        'strategy',
        `You asked about this, and ${first} answered vaguely. What is the best next step?`,
        `Stay with it and ask more specifically, for example: “${guarded.hint}”`,
        [
          'Accept the answer and move on to the next topic',
          'Repeat the same question word for word',
          `Tell ${first} that you need an honest answer`,
        ],
        `A vague answer often opens to a specific, unhurried follow-up once ${subject} trusts you. Moving on left this finding hidden: ${sentence(guarded.truth)}`,
        guarded.patientWords!,
      ),
    )
  const clue = clues[0]
  const empathic = report.timeline.some((t) =>
    t.events.some((e) => e.kind === 'empathy'),
  )
  if (clue)
    strategy.push(
      make(
        'clue:' + clue.factId,
        'strategy',
        `${first} ${said} this. What is the best reply?`,
        'That sounds important to you. Can you tell me more about it?',
        [
          'Don’t worry, I’m sure it’s nothing serious.',
          'Okay. Do you have any allergies?',
          'Let’s focus on your symptoms first.',
        ],
        'Naming the feeling and inviting more builds trust. Patients often share their real worry next, and quick reassurance closes that door. ' +
          (empathic
            ? 'You picked up a feeling like this during the interview.'
            : 'You did not pick up a feeling like this during the interview.'),
        clue.text,
      ),
    )
  const closed =
    report.dimensions.find((d) => d.name === 'Closing summary')?.score === 5
  strategy.push(
    make(
      'closing',
      'strategy',
      'Your time is nearly up. What is the best way to close the interview?',
      'Summarise what you heard and ask whether you missed anything',
      [
        'Thank the patient and say goodbye',
        'Tell the patient the most likely diagnosis',
        'Ask one more question about a new topic',
      ],
      'A summary lets the patient correct you and add what is missing. ' +
        (closed
          ? 'You closed with one this time.'
          : 'You did not close with one this time.'),
    ),
  )
  const introduced =
    report.dimensions.find((d) => d.name === 'Opening')?.score === 5
  strategy.push(
    make(
      'opening',
      'strategy',
      'What is the best way to begin a history?',
      'Introduce yourself, check who you are speaking to, and ask an open question',
      [
        'Start with a list of yes or no questions',
        'Ask straight away about smoking and alcohol',
        'Tell the patient what you think is wrong',
      ],
      'An introduction and an open question let the patient tell the story in their own words, which brings out more findings early. ' +
        (introduced
          ? 'You introduced yourself and checked who you were speaking to this time.'
          : 'You did not both introduce yourself and check who you were speaking to this time.'),
    ),
  )
  missed.slice(1, 3).forEach((f, i) => strategy.push(nextQuestion(f, i + 1)))

  // Up to three about the patient, at least two about technique, five in all.
  // A short interview has little to recall, so technique fills the rest.
  const take = Math.min(3, symptoms.length)
  return [...symptoms.slice(0, take), ...strategy.slice(0, QUIZ_LENGTH - take)]
}

export function quizResult(
  report: Debrief,
  questions: QuizQuestion[],
  state: QuizState,
): QuizResult | undefined {
  if (state.status !== 'done') return undefined
  const correct = questions.filter(
    (q, i) => state.choices[i] === q.answer,
  ).length
  const bonus = QUIZ_POINTS * correct
  return {
    conversation: report.overall,
    bonus,
    overall: Math.min(100, report.overall + bonus),
  }
}

export function quizView(
  report: Debrief,
  questions: QuizQuestion[],
  state: QuizState,
): QuizView {
  return {
    status: state.status,
    questions: questions.map(({ answer, explanation, ...q }, i) => {
      const choice = state.choices[i] ?? null
      return choice === null
        ? { ...q, choice }
        : { ...q, choice, answer, explanation }
    }),
    correct: questions.filter((q, i) => state.choices[i] === q.answer).length,
    total: questions.length,
    ...(state.status === 'done'
      ? { result: quizResult(report, questions, state) }
      : {}),
  }
}
