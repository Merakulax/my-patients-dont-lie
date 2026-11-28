import { claimParts } from '../../scoring/claims'
import { hasWords, playbackNote, type Grade } from '../../shared/session'
import { Interpretations, type ReviewTurn } from './evidence'
import { isUncovered, type summarize } from './summary'

type Fact = Grade['facts'][number]

type Heard = { turnId: string | null; quote: string; meaning?: string }
type Group = { turn?: ReviewTurn; heard: Heard[] }

// One group per turn that contributed. In a voice interview a finding can be
// built from replies in several turns, so each quote stays with its own turn.
function groupsFor(f: Fact, turns: Map<string, ReviewTurn>): Group[] {
  if (f.sources?.length) {
    const groups = new Map<string, Group>()
    for (const s of [...f.sources].sort((a, b) => a.part - b.part)) {
      const group = groups.get(s.turnId) ?? {
        turn: turns.get(s.turnId),
        heard: [],
      }
      group.heard.push({
        turnId: s.turnId,
        quote: s.quote,
        meaning: s.meaning,
      })
      groups.set(s.turnId, group)
    }
    return Array.from(groups.values()).sort(
      (a, b) => (a.turn?.number ?? Infinity) - (b.turn?.number ?? Infinity),
    )
  }
  // Typed interviews have no per-part sources: show the one question and reply.
  const turn =
    turns.get(f.questionTurnId ?? '') ?? turns.get(f.patientTurnId ?? '')
  return [
    {
      turn,
      heard: f.patientWords
        ? [{ turnId: f.patientTurnId, quote: f.patientWords }]
        : [],
    },
  ]
}

function asked(turn: ReviewTurn | undefined, patient: string) {
  if (!turn) return null
  if (turn.input === 'opening') return `${patient}’s opening line`
  if (hasWords(turn.question)) return 'You: “' + turn.question + '”'
  return turn.inputTranscriptStatus === 'completed'
    ? 'No speech recognized'
    : 'Speech transcript unavailable'
}

function firstTurn(f: Fact, turns: Map<string, ReviewTurn>) {
  return groupsFor(f, turns)[0]?.turn?.number ?? Infinity
}

export function Evidence({
  fact,
  turns,
  patient,
}: {
  fact: Fact
  turns: Map<string, ReviewTurn>
  patient: string
}) {
  return (
    <div className="db-evidence">
      {groupsFor(fact, turns).map((group, g) => (
        <div key={g} className="db-evidence-turn">
          <span className="mono db-turn">
            {group.turn ? 'Turn ' + group.turn.number : ''}
          </span>
          <div className="db-source-body">
            {asked(group.turn, patient) && (
              <p className="db-asked">{asked(group.turn, patient)}</p>
            )}
            {group.turn && (
              <div className="db-understood">
                <Interpretations turn={group.turn} patient={patient} />
              </div>
            )}
            {group.heard.map((h, i) => {
              // Never present a reply as confirmed when playback says otherwise.
              const status = h.turnId ? turns.get(h.turnId)?.status : undefined
              const note = status && playbackNote(status)
              return note ? (
                <p key={i} className="db-note">
                  {note}
                </p>
              ) : (
                <div key={i} className="db-heard">
                  {h.meaning && <span className="db-meaning">{h.meaning}</span>}
                  <blockquote>“{h.quote}”</blockquote>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

// What the patient did say about a missed finding, when anything was said.
function Heard({
  fact: f,
  turns,
  patient,
}: {
  fact: Fact
  turns: Map<string, ReviewTurn>
  patient: string
}) {
  if (f.status === 'partially_disclosed' && f.sources?.length) {
    const heard = new Set(f.sources.map((s) => s.part))
    const missing = claimParts(f.id, f.truth).filter((_, i) => !heard.has(i))
    return (
      <div className="db-heard-block">
        <span className="eyebrow">What you heard</span>
        <Evidence fact={f} turns={turns} patient={patient} />
        {missing.length > 0 && (
          <p className="db-missing">
            <b>Still missing</b> {missing.join(' ')}
          </p>
        )}
      </div>
    )
  }
  if (
    (f.status === 'deflection_accepted' ||
      f.status === 'smoking_acknowledged') &&
    f.patientWords
  )
    return (
      <div className="db-heard-block">
        <span className="eyebrow">What the patient said</span>
        <Evidence fact={f} turns={turns} patient={patient} />
        <p className="db-missing">
          <b>{f.label}.</b> You did not follow this up.
        </p>
      </div>
    )
  return null
}

export function Missed({
  summary,
  turns,
  patient,
}: {
  summary: ReturnType<typeof summarize>
  turns: Map<string, ReviewTurn>
  patient: string
}) {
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
              <Heard fact={f} turns={turns} patient={patient} />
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

export function Sources({
  report,
  turns,
  patient,
}: {
  report: Grade
  turns: Map<string, ReviewTurn>
  patient: string
}) {
  const rows = report.facts
    .filter(isUncovered)
    .map((f) => ({ f, number: firstTurn(f, turns) }))
    .sort((a, b) => a.number - b.number)
  if (!rows.length) return null
  return (
    <section className="db-section" aria-labelledby="db-sources">
      <h2 id="db-sources">Where each finding came from</h2>
      <ol className="db-sources">
        {rows.map(({ f }) => (
          <li key={f.id}>
            <Evidence fact={f} turns={turns} patient={patient} />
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
