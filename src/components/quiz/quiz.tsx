'use client'

import { Check, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { QUIZ_POINTS, type QuizView } from '../../scoring/quiz'

const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']
const word = (n: number) => words[n] ?? String(n)

export const kindLabel = {
  symptoms: 'What you heard',
  strategy: 'Your approach',
} as const

// The optional quiz between the end of the interview and the score (#62).
export function Quiz({
  quiz,
  patient,
  onAnswer,
  onDone,
}: {
  quiz: QuizView
  patient: string
  onAnswer: (
    data: { index: number; choice: number } | { skip: true },
  ) => Promise<void>
  onDone: () => void
}) {
  const firstOpen = quiz.questions.findIndex((q) => q.choice === null)
  const answered = firstOpen !== 0
  // A reload in the middle of the quiz picks up at the next open question.
  const [started, setStarted] = useState(answered)
  const [index, setIndex] = useState(Math.max(0, firstOpen))
  const [picked, setPicked] = useState<number | null>(null)
  // After "Finish quiz": a short result beat before the reveal.
  const [finished, setFinished] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const question = quiz.questions[index]
  const checked = question?.choice != null
  const last = index === quiz.questions.length - 1

  useEffect(() => {
    heading.current?.focus()
  }, [started, index, finished])
  useEffect(() => {
    if (checked) feedback.current?.focus()
  }, [checked])

  const send = async (
    data: { index: number; choice: number } | { skip: true },
  ) => {
    setBusy(true)
    setError(null)
    try {
      await onAnswer(data)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your answer.')
      return false
    } finally {
      setBusy(false)
    }
  }
  const skip = async () => {
    if (await send({ skip: true })) onDone()
  }
  const skipButton = (
    <button
      type="button"
      className="quiz-skip"
      onClick={() => void skip()}
      disabled={busy}
    >
      Skip to score
    </button>
  )
  const alert = error && (
    <p role="alert" className="quiz-error">
      {error}
    </p>
  )

  const recall = quiz.questions.filter((q) => q.kind === 'symptoms').length
  const approach = quiz.questions.length - recall
  const mix = recall
    ? `${word(recall)} about what ${patient} told you, ${word(approach).toLowerCase()} about how you asked.`
    : `${word(approach)} about how you asked, since the interview was short.`

  if (finished) {
    const bonus = quiz.result?.bonus ?? QUIZ_POINTS * quiz.correct
    return (
      <section className="quiz" aria-labelledby="quiz-done">
        <div className="quiz-offer">
          <span className="eyebrow">Quiz done</span>
          <h1 id="quiz-done" ref={heading} tabIndex={-1}>
            {quiz.correct} of {quiz.total} right
          </h1>
          <p>
            {bonus
              ? `+${bonus} bonus points on top of your interview score.`
              : 'No bonus points this time, and nothing taken away.'}{' '}
            Next, how the interview went.
          </p>
          <div className="quiz-actions">
            <button type="button" className="primary" onClick={onDone}>
              See your results
            </button>
          </div>
        </div>
      </section>
    )
  }

  if (!started)
    return (
      <section className="quiz" aria-labelledby="quiz-title">
        <div className="quiz-offer">
          <span className="eyebrow">Before your score</span>
          <h1 id="quiz-title" ref={heading} tabIndex={-1}>
            {word(quiz.questions.length)} quick questions before your score?
          </h1>
          <p>
            {mix} It takes about a minute. Recalling what you just heard helps
            you keep it.
          </p>
          <p className="quiz-note">
            Each right answer adds {QUIZ_POINTS} bonus points to your score. A
            wrong answer or a skip costs nothing.
          </p>
          {alert}
          <div className="quiz-actions">
            <button
              type="button"
              className="primary"
              onClick={() => setStarted(true)}
              disabled={busy}
            >
              Start quiz
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => void skip()}
              disabled={busy}
            >
              Skip to score
            </button>
          </div>
        </div>
      </section>
    )

  const right = checked && question.choice === question.answer
  const choice = checked ? question.choice : picked
  return (
    <section className="quiz" aria-labelledby="quiz-question">
      <div className="quiz-card">
        <div className="quiz-top">
          <span className="quiz-count mono">
            {index + 1} of {quiz.questions.length}
          </span>
          <ol className="quiz-progress" aria-hidden="true">
            {quiz.questions.map((q, i) => (
              <li
                key={q.id}
                data-state={
                  q.choice === null
                    ? i === index
                      ? 'current'
                      : 'open'
                    : q.choice === q.answer
                      ? 'right'
                      : 'wrong'
                }
              />
            ))}
          </ol>
          {skipButton}
        </div>
        <span className="quiz-kind" data-kind={question.kind}>
          {kindLabel[question.kind]}
        </span>
        {question.quote && (
          <blockquote className="quiz-quote">“{question.quote}”</blockquote>
        )}
        <h1 id="quiz-question" ref={heading} tabIndex={-1}>
          {question.prompt}
        </h1>
        <fieldset className="quiz-options" disabled={checked || busy}>
          <legend className="sr">Answers</legend>
          {question.options.map((option, i) => {
            const state = !checked
              ? undefined
              : i === question.answer
                ? 'right'
                : i === question.choice
                  ? 'wrong'
                  : 'other'
            return (
              <label key={i} className="quiz-option" data-state={state}>
                <input
                  type="radio"
                  name={'quiz-' + question.id}
                  value={i}
                  checked={choice === i}
                  onChange={() => setPicked(i)}
                />
                <span>{option}</span>
                {state === 'right' && (
                  <Check size={18} aria-label="Right answer" />
                )}
                {state === 'wrong' && <X size={18} aria-label="Your answer" />}
              </label>
            )
          })}
        </fieldset>
        {alert}
        {checked ? (
          <div
            className="quiz-feedback"
            data-state={right ? 'right' : 'wrong'}
            ref={feedback}
            tabIndex={-1}
          >
            <p className="quiz-verdict">{right ? 'Right.' : 'Not quite.'}</p>
            <p>{question.explanation}</p>
            <div className="quiz-actions">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (last) setFinished(true)
                  else {
                    setPicked(null)
                    setIndex(index + 1)
                  }
                }}
              >
                {last ? 'Finish quiz' : 'Next question'}
              </button>
            </div>
          </div>
        ) : (
          <div className="quiz-actions">
            <button
              type="button"
              className="primary"
              disabled={picked === null || busy}
              onClick={() =>
                picked !== null && void send({ index, choice: picked })
              }
            >
              Check answer
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
