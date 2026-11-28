import { Download, RotateCcw } from 'lucide-react'
import type { Grade } from '../../shared/session'
import type { summarize } from './summary'

export function Steps() {
  return (
    <div className="db-steps">
      <ol aria-label="Progress">
        <li>Interview</li>
        <li aria-current="step">
          <span>Debrief</span>
        </li>
      </ol>
    </div>
  )
}

const clock = (seconds: number) => {
  const whole = Math.round(seconds)
  return (
    String(Math.floor(whole / 60)).padStart(2, '0') +
    ':' +
    String(whole % 60).padStart(2, '0')
  )
}

export function PatientLine({
  patient,
  report,
  id,
  reset,
}: {
  patient: { name: string; age: number | null; portrait: string }
  report: Grade
  id: string
  // Without a next lesson to offer, the header keeps a plain restart.
  reset?: () => void
}) {
  const questions = report.metrics.questions
  return (
    <div className="db-patient">
      <img src={patient.portrait} alt="" />
      <div className="db-patient-text">
        <span className="eyebrow">Your patient was</span>
        <h1>
          {patient.name}
          {patient.age !== null && ', ' + patient.age}
        </h1>
        <p>
          <span className="mono">{clock(report.metrics.durationSeconds)}</span>{' '}
          · {questions} {questions === 1 ? 'question' : 'questions'}
        </p>
        {report.diagnosis && (
          <p className="db-patient-case">The case: {report.diagnosis}</p>
        )}
      </div>
      <div className="report-actions">
        <a
          className="secondary"
          href={'/api/sessions/' + id + '/export'}
          download
        >
          <Download size={16} /> Export session
        </a>
        {reset && (
          <button className="primary" onClick={reset}>
            <RotateCcw size={16} /> New interview
          </button>
        )}
      </div>
    </div>
  )
}

export function Topics({ summary }: { summary: ReturnType<typeof summarize> }) {
  return (
    <section className="db-section" aria-labelledby="db-looked">
      <h2 id="db-looked">Where you looked</h2>
      <ul className="db-topics">
        {summary.topics.map((topic) => (
          <li key={topic.name}>
            <span className="db-topic-name">{topic.name}</span>
            <span className="db-segments" aria-hidden="true">
              {topic.segments.map((hit, i) => (
                <span key={i} className={hit ? 'hit' : 'miss'} />
              ))}
            </span>
            <span className="mono db-topic-count">
              {topic.found} of {topic.total}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
