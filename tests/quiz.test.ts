import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { validateCase, type CaseFile } from '../src/engine/case/validate'
import {
  addTurn,
  answerQuiz,
  confirm,
  createSession,
  finish,
  readSession,
  RequestError,
  snapshot,
  type Session,
} from '../src/server/records'

function interview(questions: string[], caseId = 'gp-001') {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-quiz-'))
  const { s } = createSession('text', 'full', caseId)
  for (const t of s.turns) confirm(s, t)
  questions.forEach((q, i) => confirm(s, addTurn(s, 'ask-' + i, q, 'typed')))
  finish(s)
  return s
}
const heardFacts = (s: Session) =>
  new Set(
    [...s.report!.facts, ...s.report!.alsoFound]
      .filter((f) => f.revealedAt !== null)
      .map((f) => f.id),
  )
const asks = [
  'Hello, I am Sam, a medical student. Can you confirm your name and date of birth?',
  'What brought you in today?',
  'What does nothing feel like?',
  'Which day did it start?',
  'Does exercise or rest change it?',
  'Do you smoke?',
]

test('the quiz asks only about findings the student heard, and mixes in technique', () => {
  const s = interview(asks)
  const quiz = snapshot(s).quiz!
  assert.equal(quiz.status, 'open')
  assert.equal(quiz.questions.length, 5)
  const heard = heardFacts(s)
  const symptoms = quiz.questions.filter((q) => q.kind === 'symptoms')
  assert.ok(symptoms.length >= 1 && symptoms.length <= 3)
  for (const q of symptoms) assert.ok(heard.has(q.id.split(':')[1]), q.id)
  assert.ok(quiz.questions.filter((q) => q.kind === 'strategy').length >= 2)
  for (const q of quiz.questions) {
    assert.equal(q.options.length, 4)
    assert.equal(new Set(q.options).size, 4)
    // The answer stays on the server until the student has chosen.
    assert.equal(q.answer, undefined)
    assert.equal(q.explanation, undefined)
  }
  // The vague smoking answer becomes a question about following it up.
  assert.ok(quiz.questions.some((q) => q.id === 'guarded:soc.smoking'))
  // A reload shows the same questions in the same order.
  assert.deepEqual(snapshot(readSession(s.id)).quiz, quiz)
})

test('a short interview asks what would have helped, never about unheard findings', () => {
  const s = interview([])
  const quiz = snapshot(s).quiz!
  const heard = heardFacts(s)
  assert.equal(quiz.questions.length, 5)
  for (const q of quiz.questions)
    if (q.kind === 'symptoms') assert.ok(heard.has(q.id.split(':')[1]))
  assert.ok(quiz.questions.some((q) => q.id.startsWith('next:')))
})

test('five answers finish the quiz and add a bonus that never lowers the score', () => {
  const s = interview(asks)
  const first = snapshot(s).quiz!
  answerQuiz(s, { index: 0, choice: 0 })
  const one = snapshot(s).quiz!
  assert.equal(one.status, 'open')
  assert.equal(typeof one.questions[0].answer, 'number')
  assert.ok(one.questions[0].explanation)
  assert.equal(one.questions[1].answer, undefined)
  // An answer is final.
  answerQuiz(s, { index: 0, choice: 1 })
  assert.equal(snapshot(s).quiz!.questions[0].choice, 0)
  for (let i = 1; i < first.questions.length; i++)
    answerQuiz(s, { index: i, choice: 0 })
  const done = snapshot(readSession(s.id)).quiz!
  assert.equal(done.status, 'done')
  const correct = done.questions.filter((q) => q.choice === q.answer).length
  assert.equal(done.correct, correct)
  assert.deepEqual(done.result, {
    conversation: s.report!.overall,
    bonus: 2 * correct,
    overall: Math.min(100, s.report!.overall + 2 * correct),
  })
  assert.throws(
    () => answerQuiz(s, { skip: true }),
    (e) => e instanceof RequestError && e.status === 409,
  )
})

test('skipping, also part way through, leaves the interview score alone', () => {
  const s = interview(asks)
  answerQuiz(s, { index: 0, choice: 2 })
  answerQuiz(s, { skip: true })
  const quiz = snapshot(readSession(s.id)).quiz!
  assert.equal(quiz.status, 'skipped')
  assert.equal(quiz.result, undefined)
  assert.throws(
    () => answerQuiz(s, { index: 1, choice: 0 }),
    (e) => e instanceof RequestError && e.status === 409,
  )
})

test('the quiz waits for the end and rejects unknown answers', () => {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-quiz-'))
  const { s } = createSession('text')
  assert.equal(snapshot(s).quiz, undefined)
  assert.throws(
    () => answerQuiz(s, { skip: true }),
    (e) => e instanceof RequestError && e.status === 409,
  )
  finish(s)
  for (const bad of [
    { index: 9, choice: 0 },
    { index: 0, choice: 4 },
    { index: '0', choice: 0 },
  ])
    assert.throws(
      () => answerQuiz(s, bad),
      (e) => e instanceof RequestError && e.status === 400,
    )
})

test('every patient in the waiting room has recall questions, and the check catches a broken one', () => {
  for (const name of ['kappel', 'addo', 'martens', 'imai']) {
    const c: CaseFile = JSON.parse(readFileSync(`cases/${name}.json`, 'utf8'))
    assert.ok(c.facts.filter((f) => f.quiz).length >= 10, name)
  }
  const c: CaseFile = JSON.parse(readFileSync('cases/addo.json', 'utf8'))
  const fact = c.facts.find((f) => f.quiz)!
  fact.quiz = { ...fact.quiz!, wrong: [fact.quiz!.answer, 'b', 'c'] }
  assert.match(validateCase(c).join('\n'), /three different "wrong" answers/)
})

test('every prompt is different, and a stored quiz of another length still works', () => {
  const s = interview([])
  const quiz = snapshot(s).quiz!
  assert.equal(new Set(quiz.questions.map((q) => q.prompt)).size, 5)
  // A "next question" quiz only offers findings the student never reached.
  for (const q of quiz.questions.filter((q) => q.id.startsWith('next:'))) {
    const fact = s.report!.facts.find((f) => f.id === q.id.slice(5))!
    assert.equal(fact.status, 'missed')
  }
  s.quiz = { status: 'open', choices: [0, 0, 0, 0] }
  answerQuiz(s, { index: 4, choice: 0 })
  assert.equal(snapshot(s).quiz!.status, 'done')
  s.quiz = { status: 'open', choices: [0] }
  answerQuiz(s, { index: 1, choice: 0 })
  assert.equal(snapshot(s).quiz!.status, 'open')
})
