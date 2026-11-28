import { ChevronDown, Download, RotateCcw } from 'lucide-react'
import type { Grade } from '../../shared/session'
import type { ReviewTurn } from './evidence'
import { QuestionEvidence } from './evidence'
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
  reset: () => void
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
      </div>
      <div className="report-actions">
        <a
          className="secondary"
          href={'/api/sessions/' + id + '/export'}
          download
        >
          <Download size={16} /> Export session
        </a>
        <button className="primary" onClick={reset}>
          <RotateCcw size={16} /> New interview
        </button>
      </div>
    </div>
  )
}

export function Summary({
  report,
  summary,
  turns,
  patient,
}: {
  report: Grade
  summary: ReturnType<typeof summarize>
  turns: Map<string, ReviewTurn>
  patient: string
}) {
  return (
    <div className="db-summary-block">
      <div className="db-summary">
        <section
          className="db-card db-uncovered"
          aria-labelledby="db-uncovered"
        >
          <h2 id="db-uncovered" className="eyebrow">
            Findings uncovered
          </h2>
          <p className="db-count">
            <span>{summary.found}</span> of {summary.total}
          </p>
          <p>{summary.sentence}</p>
        </section>
        <section className="db-card" aria-labelledby="db-talked">
          <h2 id="db-talked" className="eyebrow">
            How you talked
          </h2>
          <ul className="db-dimensions">
            {report.dimensions.map((d) => (
              <li key={d.name}>
                <details>
                  <summary>
                    <span className="db-score">
                      {Number(d.score.toFixed(1))} / 5
                    </span>
                    <span>{d.name}</span>
                    <ChevronDown className="chevron" size={16} />
                  </summary>
                  {d.evidence.length ? (
                    d.evidence.map((id) => {
                      const t = turns.get(id)
                      return (
                        t && (
                          <QuestionEvidence
                            key={id}
                            turn={t}
                            patient={patient}
                          />
                        )
                      )
                    })
                  ) : (
                    <p>No specific turn was flagged for this dimension.</p>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
        <section className="db-card" aria-labelledby="db-conclusion">
          <h2 id="db-conclusion" className="eyebrow">
            The case
          </h2>
          <p className="db-diagnosis">{report.diagnosis}</p>
        </section>
      </div>
      <p className="db-totals">
        Overall <b>{report.overall}%</b> · Coverage <b>{report.coverage}%</b> ·
        Communication <b>{report.communication}%</b> · Efficiency{' '}
        <b>{report.efficiency}%</b>
      </p>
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
