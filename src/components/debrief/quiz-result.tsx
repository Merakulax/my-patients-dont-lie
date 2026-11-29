import { ChevronDown } from 'lucide-react'
import { QUIZ_POINTS, type QuizView } from '../../scoring/quiz'
import { kindLabel } from '../quiz/quiz'

// How the quiz after the interview counted towards the result (#62).
export function QuizResult({
  quiz,
  conversation,
}: {
  quiz: QuizView
  conversation: number
}) {
  if (quiz.status === 'skipped')
    return (
      <article className="review-card quiz-result">
        <h2>Quiz skipped</h2>
        <p>
          No bonus this time. Your score is the interview alone:{' '}
          <span className="mono">{conversation}</span>.
        </p>
      </article>
    )
  const result = quiz.result
  if (!result) return null
  const capped = result.conversation + result.bonus > result.overall
  return (
    <article className="review-card quiz-result">
      <h2>Quiz bonus</h2>
      <p className="quiz-score">
        <span className="mono">{result.conversation}</span>
        <span className="quiz-bonus mono">+{result.bonus} quiz</span>
        <span className="quiz-bonus mono">= {result.overall}</span>
      </p>
      <p>
        {quiz.correct} of {quiz.total} right. Each right answer adds{' '}
        {QUIZ_POINTS} points to your interview score, so the quiz can only add.
        {capped && ' The total stops at 100.'} The rings show the interview
        alone, and quiz answers do not change your skill levels.
      </p>
      <details>
        <summary>
          <span>Review your answers</span>
          <ChevronDown className="chevron" size={16} />
        </summary>
        <ol>
          {quiz.questions.map((q) => {
            const right = q.choice === q.answer
            return (
              <li key={q.id}>
                <small>{kindLabel[q.kind]}</small>
                <p>
                  <strong>{q.prompt}</strong>
                </p>
                {q.quote && <blockquote>“{q.quote}”</blockquote>}
                <p
                  className="quiz-review-answer"
                  data-state={right ? 'right' : 'wrong'}
                >
                  {right ? 'Your answer, right: ' : 'Your answer: '}
                  {q.choice === null ? '–' : q.options[q.choice]}
                </p>
                {!right && q.answer !== undefined && (
                  <p>Right answer: {q.options[q.answer]}</p>
                )}
                {q.explanation && <p>{q.explanation}</p>}
              </li>
            )
          })}
        </ol>
      </details>
    </article>
  )
}
