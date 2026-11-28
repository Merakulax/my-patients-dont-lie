import { ChevronDown } from 'lucide-react'
import type { Grade, VisibleTurn } from '../shared/session'
import { Transcript, type ReviewTurn } from './debrief/evidence'
import { Missed, Sources } from './debrief/findings'
import { PatientLine, Steps, Summary, Topics } from './debrief/header'
import { QuizResult } from './debrief/quiz-result'
import type { QuizView } from '../scoring/quiz'
import { casePortrait } from './start/cases'
import { summarize } from './debrief/summary'

export function Debrief({
  report,
  id,
  reset,
  sessionTurns,
  patient,
  caseId,
  quiz,
}: {
  report: Grade
  quiz?: QuizView
  sessionTurns?: VisibleTurn[]
  caseId?: string
  patient?: { name: string | null; age: number | null }
  id: string
  reset: () => void
}) {
  const deliveryStatuses = new Map(sessionTurns?.map((t) => [t.id, t.status]))
  const turns = new Map<string, ReviewTurn>(
    report.timeline.map((turn, index) => [
      turn.id,
      { ...turn, number: index + 1, status: deliveryStatuses.get(turn.id) },
    ]),
  )
  const summary = summarize(report)
  const shown = {
    name: patient?.name ?? 'Patient',
    age: patient?.age ?? null,
    portrait: casePortrait(caseId, 'neutral'),
  }
  const first = shown.name.split(' ')[0]
  return (
    <>
      <Steps />
      <section className="report">
        <PatientLine patient={shown} report={report} id={id} reset={reset} />
        {report.speechReview?.provisional && (
          <article className="review-card">
            <h2>Provisional grade</h2>
            <p>
              {report.speechReview.issues.length} patient{' '}
              {report.speechReview.issues.length === 1
                ? 'response needs'
                : 'responses need'}{' '}
              review. Missing evidence and inaccurate patient statements can
              lower coverage and efficiency even when you asked an appropriate
              question.
            </p>
            {report.speechReview.issues.map((issue) => (
              <details key={issue.turnId}>
                <summary>
                  <span>
                    Turn {turns.get(issue.turnId)?.number} ·{' '}
                    {issue.status === 'verified'
                      ? 'Patient statement outside the approved history'
                      : 'Evidence check incomplete'}
                  </span>
                  <ChevronDown className="chevron" size={16} />
                </summary>
                {(issue.status === 'verified'
                  ? issue.deviations
                  : [issue.transcript]
                ).map((quote, index) => (
                  <blockquote key={index}>
                    {quote || 'Transcript unavailable'}
                  </blockquote>
                ))}
              </details>
            ))}
          </article>
        )}
        {quiz && <QuizResult quiz={quiz} conversation={report.overall} />}
        <Summary
          report={report}
          summary={summary}
          turns={turns}
          patient={first}
        />
        <Topics summary={summary} />
        <Missed summary={summary} turns={turns} patient={first} />
        <Sources report={report} turns={turns} patient={first} />
        <article className="review-card db-transcript">
          <details>
            <summary>
              <span>Full transcript</span>
              <small>{turns.size} turns</small>
              <ChevronDown className="chevron" size={16} />
            </summary>
            <Transcript turns={Array.from(turns.values())} patient={first} />
          </details>
        </article>
      </section>
    </>
  )
}
