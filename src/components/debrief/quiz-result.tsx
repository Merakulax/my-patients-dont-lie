import { ChevronDown } from 'lucide-react'
import type { QuizView } from '../../scoring/quiz'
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
          Your overall result is the interview alone:{' '}
          <span className="mono">{conversation}</span>.
        </p>
      </article>
    )
  const result = quiz.result
  if (!result) return null
  const share = Math.round(100 * result.weight)
  return (
    <article className="review-card quiz-result">
      <h2>Quiz</h2>
      <div className="quiz-score">
        <span>
          <strong className="mono">
            {quiz.correct} of {quiz.total}
          </strong>{' '}
          right
        </span>
        <span>
          Overall with the quiz:{' '}
          <strong className="mono">{result.overall}</strong>
        </span>
      </div>
      <p>
        The interview ({result.conversation}) counts {100 - share}% and the quiz
        ({result.quiz}) counts {share}%. Coverage, communication and efficiency
        below are from the interview alone.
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
