import { ChevronDown } from 'lucide-react'
import type { Grade, VisibleTurn } from '../shared/session'
import { Transcript, type ReviewTurn } from './debrief/evidence'
import { Missed, Sources } from './debrief/findings'
import { PatientLine, Steps, Topics } from './debrief/header'
import {
  NextLesson,
  RingsLegend,
  RingsSvg,
  SkillLevels,
  SkillRows,
  type NextLessonView,
} from './debrief/progress'
import type { SessionChange, SkillId } from '../student/model'
import { casePortrait } from './start/cases'
import { summarize } from './debrief/summary'

export function Debrief({
  report,
  id,
  reset,
  sessionTurns,
  patient,
  caseId,
  change,
  levels,
  next,
  onNext,
}: {
  report: Grade
  // This session's entry in the student model, if it updated the skills.
  change?: SessionChange
  // Current levels, shown when the session was too short to update them.
  levels?: Record<SkillId, number>
  next?: NextLessonView
  onNext?: () => void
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
        <PatientLine
          patient={shown}
          report={report}
          id={id}
          reset={next && onNext ? undefined : reset}
        />
        <SessionProgress
          report={report}
          findings={summary}
          change={change}
          levels={levels}
        />
        {next && onNext && <NextLesson next={next} onNext={onNext} />}
        {change && (
          <p className="sm-footnote">
            Feedback and repeated practice are the features most often cited for
            effective simulation learning (Issenberg 2005). This page answers
            how you are going and where to next (Hattie and Timperley 2007).
          </p>
        )}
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

function SessionProgress({
  report,
  findings,
  change,
  levels,
}: {
  report: Grade
  findings: { found: number; total: number }
  change?: SessionChange
  levels?: Record<SkillId, number>
}) {
  const tooShort = !change && report.metrics.questions < 3 && !!levels
  return (
    <div className={'sm-progress' + (change || tooShort ? '' : ' solo')}>
      <section className="sm-rings" aria-labelledby="sm-rings-title">
        <h2 id="sm-rings-title" className="eyebrow">
          This session
        </h2>
        <div className="sm-rings-row">
          <RingsSvg report={report} />
          <RingsLegend report={report} findings={findings} />
        </div>
        <p>Overall is 70% history, 20% communication and 10% efficiency.</p>
      </section>
      {change ? (
        <section
          className="db-card sm-levels"
          aria-labelledby="sm-levels-title"
        >
          <div className="sm-levels-head">
            <h2 id="sm-levels-title" className="eyebrow">
              Your skills after this session
            </h2>
            <span>The line marks where you started</span>
          </div>
          <SkillRows change={change} />
        </section>
      ) : (
        tooShort && (
          <section
            className="db-card sm-levels"
            aria-labelledby="sm-levels-title"
          >
            <div className="sm-levels-head">
              <h2 id="sm-levels-title" className="eyebrow">
                Your skills
              </h2>
            </div>
            <p className="sm-too-short">
              Too short to update your skills. Ask at least three questions.
            </p>
            <SkillLevels levels={levels} />
          </section>
        )
      )}
    </div>
  )
}
