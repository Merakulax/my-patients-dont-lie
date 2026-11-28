import { Download, RotateCcw } from 'lucide-react'
import type { Grade } from '../../shared/session'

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
  onNext,
}: {
  patient: { name: string; age: number | null; portrait: string }
  report: Grade
  id: string
  reset: () => void
  // With a next lesson to offer, the main action starts it.
  onNext?: () => void
}) {
  const questions = report.metrics.questions
  return (
    <div className="db-patient">
      <img src={patient.portrait} alt="" />
      <div className="db-patient-text">
        <h1>
          {patient.name}
          {patient.age !== null && ', ' + patient.age}
        </h1>
        {report.diagnosis && (
          <p className="db-patient-case">{report.diagnosis}</p>
        )}
        <p>
          <span className="mono">{clock(report.metrics.durationSeconds)}</span>{' '}
          · {questions} {questions === 1 ? 'question' : 'questions'}
        </p>
      </div>
      <div className="report-actions">
        <a
          className="secondary"
          href={'/api/sessions/' + id + '/export'}
          download
        >
          <Download size={16} /> Export session
        </a>
        {onNext ? (
          <button className="primary" onClick={onNext}>
            Start next case
          </button>
        ) : (
          <button className="primary" onClick={reset}>
            <RotateCcw size={16} /> New interview
          </button>
        )}
      </div>
    </div>
  )
}
