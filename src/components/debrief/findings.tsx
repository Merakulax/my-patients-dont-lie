import { hasWords, playbackNote, type Grade } from '../../shared/session'
import type { ReviewTurn } from './evidence'
import { isUncovered, type summarize } from './summary'

type Fact = Grade['facts'][number]

export function Missed({ summary }: { summary: ReturnType<typeof summarize> }) {
  return (
    <section className="db-section" aria-labelledby="db-missed">
      <h2 id="db-missed">What you missed, and why it matters</h2>
      {summary.missed ? (
        <ul className="db-missed">
          {summary.missedFacts.map((f) => (
            <li key={f.id} className="db-card">
              <div className="db-card-head">
                <h3>{f.truth}</h3>
                <span className="db-chips">
                  {f.critical && (
                    <span className="chip critical">Critical</span>
                  )}
                  <span className="chip warn">{f.label}</span>
                </span>
              </div>
              {/* Room for a "why it matters" paragraph; nothing to show yet. */}
              {f.hint && (
                <div className="db-opens">
                  <span className="eyebrow">A question that opens it</span>
                  <p>{f.hint}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>You found every finding.</p>
      )}
    </section>
  )
}

function quotesFor(f: Fact) {
  if (f.sources?.length)
    return f.sources.map((s) => ({ turnId: s.turnId, text: s.quote }))
  return f.patientWords
    ? [{ turnId: f.patientTurnId, text: f.patientWords }]
    : []
}

function asked(turn: ReviewTurn | undefined) {
  if (!turn) return null
  if (turn.input === 'opening') return 'Thomas’s opening line'
  if (hasWords(turn.question)) return 'You: “' + turn.question + '”'
  return turn.inputTranscriptStatus === 'completed'
    ? 'No speech recognized'
    : 'Speech transcript unavailable'
}

export function Sources({
  report,
  turns,
}: {
  report: Grade
  turns: Map<string, ReviewTurn>
}) {
  const rows = report.facts
    .filter(isUncovered)
    .map((f) => {
      const turn =
        turns.get(f.questionTurnId ?? '') ?? turns.get(f.patientTurnId ?? '')
      return { f, turn, number: turn?.number ?? Infinity }
    })
    .sort((a, b) => a.number - b.number)
  if (!rows.length) return null
  return (
    <section className="db-section" aria-labelledby="db-sources">
      <h2 id="db-sources">Where each finding came from</h2>
      <ol className="db-sources">
        {rows.map(({ f, turn }) => (
          <li key={f.id}>
            <span className="mono db-turn">
              {turn ? 'Turn ' + turn.number : ''}
            </span>
            <div className="db-source-body">
              {asked(turn) && <p className="db-asked">{asked(turn)}</p>}
              {quotesFor(f).map((q, i) => {
                // Never present a reply as confirmed when playback says otherwise.
                const status = q.turnId
                  ? turns.get(q.turnId)?.status
                  : undefined
                const note = status && playbackNote(status)
                return note ? (
                  <p key={i} className="db-note">
                    {note}
                  </p>
                ) : (
                  <blockquote key={i}>“{q.text}”</blockquote>
                )
              })}
            </div>
            <p className="db-uncovered-line">
              Uncovered: {f.truth}
              {f.label !== 'Found' && <small>{f.label}</small>}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
