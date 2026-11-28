import { ArrowUpRight, Download, RotateCcw } from 'lucide-react'
import {
  hasWords,
  playbackNote,
  type Grade,
  type VisibleTurn,
} from '../shared/session'

type ReviewTurn = Grade['timeline'][number] & {
  number: number
  status?: VisibleTurn['status']
}

function QuestionEvidence({ turn }: { turn: ReviewTurn }) {
  const empty =
    turn.inputTranscriptStatus === 'completed' && !hasWords(turn.question)
  const label = empty
    ? 'No speech recognized'
    : turn.input === 'voice' && !turn.inputTranscriptStatus
      ? 'Model interpretation'
      : turn.questionLabel
  return (
    <>
      <p>
        <b>
          Turn {turn.number} · {label}
        </b>{' '}
        {turn.question}
      </p>
      {turn.interpretation && (
        <p>
          <b>
            {empty
              ? 'Model interpretation'
              : turn.gateInterpretation
                ? 'Question sent to Thomas'
                : 'Thomas understood'}
          </b>{' '}
          {turn.interpretation}
        </p>
      )}
      {turn.gateInterpretation && (
        <p>
          <b>The case tool understood</b> {turn.gateInterpretation}
        </p>
      )}
    </>
  )
}

export function Debrief({
  report,
  id,
  reset,
  sessionTurns,
}: {
  report: Grade
  sessionTurns?: VisibleTurn[]
  id: string
  reset: () => void
}) {
  const deliveryStatuses = new Map(sessionTurns?.map((t) => [t.id, t.status]))
  const turns = new Map(
    report.timeline.map((turn, index) => [
      turn.id,
      { ...turn, number: index + 1, status: deliveryStatuses.get(turn.id) },
    ]),
  )
  const source = (id: string | null) => {
    const turn = id && turns.get(id)
    return turn ? ' · Turn ' + turn.number : ''
  }
  return (
    <section className="report">
      <div className="report-head">
        <div>
          <span className="eyebrow">SESSION DEBRIEF</span>
          <h1>Interview review</h1>
          <p>{report.diagnosis}</p>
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
      {report.speechReview?.provisional && (
        <article className="review-card">
          <h2>Provisional grade</h2>
          <p>
            {report.speechReview.issues.length} patient{' '}
            {report.speechReview.issues.length === 1
              ? 'response needs'
              : 'responses need'}{' '}
            review. Missing evidence and inaccurate patient statements can lower
            coverage and efficiency even when you asked an appropriate question.
          </p>
          {report.speechReview.issues.map((issue) => (
            <details key={issue.turnId}>
              <summary>
                Turn {turns.get(issue.turnId)?.number} ·{' '}
                {issue.status === 'verified'
                  ? 'Patient statement outside the approved history'
                  : 'Evidence check incomplete'}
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
      <div className="score-grid">
        {Object.entries({
          Overall: report.overall,
          Coverage: report.coverage,
          Communication: report.communication,
          Efficiency: report.efficiency,
        }).map(([label, value]) => (
          <div key={label}>
            <span className="eyebrow">{label}</span>
            <strong>{value}%</strong>
          </div>
        ))}
      </div>
      <div className="review-columns">
        <article className="review-card">
          <h2>Clinical coverage</h2>
          <p>
            The overall score combines clinical coverage (70%), communication
            (20%) and efficiency (10%).
          </p>
          <dl className="coverage-breakdown">
            <div>
              <dt>Weighted inquiry</dt>
              <dd>{report.untimedCoverage}%</dd>
            </div>
            <div>
              <dt>Confirmed disclosure</dt>
              <dd>{report.disclosureCoverage}%</dd>
            </div>
          </dl>
          <p>
            Weighted inquiry gives partial credit for relevant questions.
            Confirmed disclosure counts case facts the patient actually shared.
            Clinical coverage also considers when you uncovered time-sensitive
            findings.
          </p>
          <h3>Coverage by topic</h3>
          {Object.entries(report.groups).map(([name, value]) => (
            <div className="bar-row" key={name}>
              <div>
                {name}
                <b>{value}%</b>
              </div>
              <progress value={value} max={100} />
            </div>
          ))}
        </article>
        <article className="review-card">
          <h2>For your next interview</h2>
          {report.advice.length ? (
            <ul>
              {report.advice.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          ) : (
            <p>All case facts received full credit.</p>
          )}
          <h3>Unresolved critical findings</h3>
          {report.unresolvedCritical.length ? (
            <ul>
              {report.unresolvedCritical.map((f) => (
                <li key={f.id}>
                  {f.truth}
                  <small className="finding-status">
                    {report.facts.find((fact) => fact.id === f.id)?.label}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p>All critical findings were disclosed.</p>
          )}
        </article>
      </div>
      {report.timeline.some((turn) => turn.input === 'voice') && (
        <article className="review-card">
          <details>
            <summary>
              <span>Interview transcript</span>
              <small>{turns.size} turns</small>
              <ArrowUpRight size={16} />
            </summary>
            {report.timeline.some(
              (turn) => turn.interpretation || turn.gateInterpretation,
            ) && (
              <p>
                Inquiry and communication scores reflect the interpretation used
                during the interview.
              </p>
            )}
            {Array.from(turns.values()).map((turn) => (
              <div key={turn.id}>
                {turn.input !== 'opening' && <QuestionEvidence turn={turn} />}
                {turn.say && (
                  <p>
                    <b>Thomas{turn.input === 'opening' && ' · Opening'}</b>{' '}
                    {turn.say}
                  </p>
                )}
                {turn.status && playbackNote(turn.status) && (
                  <small>{playbackNote(turn.status)}</small>
                )}
              </div>
            ))}
          </details>
        </article>
      )}
      <article className="review-card communication">
        <h2>Communication evidence</h2>
        <p>
          These ratings use rules that look for specific behaviors in the
          interview.
        </p>
        <div className="continuity">
          <div>
            <b>Topical continuity</b>
            <span className="heuristic">Coherence heuristic</span>
          </div>
          <strong>{report.coherence}%</strong>
        </div>
        <p>
          Share of questions that establish or continue a clinical topic, open
          the conversation, or summarize what you heard.
        </p>
        {report.dimensions.map((d) => (
          <details key={d.name}>
            <summary>
              <span>{d.name}</span>
              <small>{Number(d.score.toFixed(1))} / 5</small>
              <ArrowUpRight size={16} />
            </summary>
            {d.evidence.length ? (
              d.evidence.map((id) => {
                const t = turns.get(id)
                return t && <QuestionEvidence key={id} turn={t} />
              })
            ) : (
              <p>No specific turn was flagged for this dimension.</p>
            )}
          </details>
        ))}
      </article>
      <article className="review-card">
        <h2>Question-level evidence</h2>
        {report.facts.map((f) => {
          const turn = f.questionTurnId
            ? turns.get(f.questionTurnId)
            : undefined
          return (
            <details key={f.id}>
              <summary>
                <span>{f.truth}</span>
                <small
                  className={
                    f.credit >= 1
                      ? 'found'
                      : f.credit <= 0
                        ? 'missed'
                        : undefined
                  }
                >
                  {f.label}
                </small>
                <ArrowUpRight size={16} />
              </summary>
              {turn && turn.input !== 'opening' && (
                <QuestionEvidence turn={turn} />
              )}
              {f.sources?.map((s) => (
                <p key={s.part}>
                  <b>
                    {s.meaning}
                    {source(s.turnId)}
                  </b>{' '}
                  “{s.quote}”
                </p>
              ))}
              {f.inquiryLabel && <p>Inquiry feedback: {f.inquiryLabel}</p>}
              {f.patientWords && !f.sources?.length && (
                <p>
                  <b>Confirmed patient response{source(f.patientTurnId)}</b>{' '}
                  {f.patientWords}
                </p>
              )}
              {f.credit < 1 && <p>{f.hint}</p>}
            </details>
          )
        })}
      </article>
    </section>
  )
}
