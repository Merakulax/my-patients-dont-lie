import { ChevronDown } from 'lucide-react'
import type { Grade, VisibleTurn } from '../shared/session'
import { Transcript, type ReviewTurn } from './debrief/evidence'
import { FindingsBySkill } from './debrief/areas'
import { PatientLine, Steps } from './debrief/header'
import {
  NextLesson,
  RingsLegend,
  type FindingCount,
  RingsSvg,
  SkillLevels,
  SkillRows,
  type NextLessonView,
} from './debrief/progress'
import type { SessionChange, SkillId } from '../student/model'
import { QuizResult } from './debrief/quiz-result'
import type { QuizView } from '../scoring/quiz'
import { casePortrait } from './start/cases'
import { bySkill, summarize } from './debrief/summary'
import { skillsHeading } from './debrief/reveal'

export function Debrief({
  report,
  id,
  reset,
  sessionTurns,
  patient,
  caseId,
  quiz,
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
        <PatientLine
          patient={shown}
          report={report}
          id={id}
          reset={reset}
          onNext={next && onNext}
        />
        <SessionProgress
          report={report}
          findings={summary}
          change={change}
          levels={levels}
          bonus={quiz?.result?.bonus}
        />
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
        {summary.safety && (
          <article className="review-card">
            <h2>Critical findings still open</h2>
            <p>{summary.safety}</p>
          </article>
        )}
        {quiz && <QuizResult quiz={quiz} conversation={report.overall} />}
        <FindingsBySkill
          areas={bySkill(report)}
          report={report}
          turns={turns}
          patient={first}
        />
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
        {next && onNext && <NextLesson next={next} onNext={onNext} />}
        {change && (
          <p className="sm-footnote">
            Feedback and repeated practice are the features most often cited for
            effective simulation learning (Issenberg 2005). This page answers
            how you are going and where to next (Hattie and Timperley 2007).
          </p>
        )}
      </section>
    </>
  )
}

// A compact strip: the reveal already showed rings and skills in full.
function SessionProgress({
  report,
  findings,
  change,
  levels,
  bonus,
}: {
  report: Grade
  findings: FindingCount
  bonus?: number
  change?: SessionChange
  levels?: Record<SkillId, number>
}) {
  const tooShort = !change && report.metrics.questions < 3 && !!levels
  return (
    <div className="sm-strip-wrap">
      <section className="sm-strip" aria-label="This session">
        <RingsSvg report={report} bonus={bonus} />
        <RingsLegend report={report} findings={findings} />
        <p className="sm-strip-note">
          Overall is 70% history, 20% communication and 10% efficiency. History
          is measured against the target for this visit&rsquo;s time.
        </p>
      </section>
      {(change || tooShort) && (
        <details className="db-card sm-fold">
          <summary>
            <span className="sm-fold-title">
              Your skills after this session
            </span>
            <span className="sm-fold-sum">
              {change
                ? skillsHeading(change)
                : 'Too short to update your skills. Ask at least three questions.'}
            </span>
            <ChevronDown className="chevron" size={16} aria-hidden="true" />
          </summary>
          <div className="sm-fold-body">
            {change ? (
              <SkillRows change={change} openFirst={false} />
            ) : (
              levels && <SkillLevels levels={levels} />
            )}
            <p className="sm-levels-note">Tick marks your previous level</p>
          </div>
        </details>
      )}
    </div>
  )
}
