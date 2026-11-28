import { ChevronDown } from 'lucide-react'
import type { Grade } from '../../shared/session'
import { Explain } from '../explain'
import type { ReviewTurn } from './evidence'
import { Evidence, Heard, firstTurn } from './findings'
import { tryNext, type SkillArea } from './summary'

type Fact = Grade['facts'][number]
type Dimension = Grade['dimensions'][number]
type Turns = Map<string, ReviewTurn>

// One sentence for each status label that does not explain itself. Keyed by
// status, since the label of a partly disclosed finding carries its count.
const STATUS_HELP: Partial<Record<string, string>> = {
  deflection_accepted:
    'The patient brushed the question off and the interview moved on. One more question would have opened it.',
  smoking_acknowledged:
    'The patient admitted smoking, but how much and for how long stayed open.',
  volunteered_not_followed:
    'The patient brought it up on their own, but no follow-up question came in the next two turns.',
  asked_direct_failed:
    'You asked about it, but too generally for the patient to open up. A more specific question gets there.',
  partially_disclosed:
    'The patient told you part of it. Some details are still missing.',
  asked_specific_low_rapport:
    'You asked the right question before the patient trusted you enough to answer fully.',
  asked_unanswered:
    'You asked a fitting question, but the reply did not cover it, often because it was cut off.',
}

function StatusChip({ fact }: { fact: Fact }) {
  if (fact.status === 'missed' || fact.label === 'Found') return null
  const help = STATUS_HELP[fact.status]
  return (
    <span className="sm-status">
      <span className="chip warn">{fact.label}</span>
      {help && <Explain label={fact.label} text={help} />}
    </span>
  )
}

function Opportunity({
  fact,
  area,
  turns,
  patient,
}: {
  fact: Fact
  area: SkillArea
  turns: Turns
  patient: string
}) {
  const next = tryNext(fact, area.name.toLowerCase())
  return (
    <li className="db-card sm-opp">
      <div className="db-card-head">
        <span className="eyebrow">{next.eyebrow}</span>
        <span className="db-chips">
          {fact.critical && <span className="chip critical">Critical</span>}
          <StatusChip fact={fact} />
        </span>
      </div>
      <p className="sm-try">{next.text}</p>
      <Heard fact={fact} turns={turns} patient={patient} />
      {/* A "why it matters" line goes here once facts carry a verified source. */}
      <details className="sm-opened">
        <summary>
          What this would have opened
          <ChevronDown className="chevron" size={14} aria-hidden="true" />
        </summary>
        <p>{fact.truth}</p>
      </details>
    </li>
  )
}

function FoundLine({
  fact,
  extra,
  turns,
  patient,
}: {
  fact: Fact
  extra?: boolean
  turns: Turns
  patient: string
}) {
  const turn = firstTurn(fact, turns)
  const help = STATUS_HELP[fact.status]
  return (
    <li>
      <details>
        <summary>
          <span className="mono sm-found-turn">
            {turn === null ? '' : 'Turn ' + turn}
          </span>
          <span className="sm-found-text">
            {fact.truth}
            {fact.label !== 'Found' && <small>{fact.label}</small>}
            {extra && <small>Outside this quick round</small>}
          </span>
          <ChevronDown className="chevron" size={16} aria-hidden="true" />
        </summary>
        <div className="sm-found-body">
          {help && <p className="db-note">{help}</p>}
          <Evidence fact={fact} turns={turns} patient={patient} />
        </div>
      </details>
    </li>
  )
}

// What each communication dimension looks like done well, and what to try.
const DIMENSION_TEXT: Record<
  string,
  { good: string; tip: string; turns: string }
> = {
  Opening: {
    good: 'You introduced yourself.',
    tip: 'Open with your name and role before the first question.',
    turns: 'Where you introduced yourself',
  },
  'Lay language': {
    good: 'You kept to everyday words.',
    tip: 'Swap medical terms for the words the patient would use.',
    turns: 'Where medical terms came up',
  },
  'Open to focused questions': {
    good: 'You opened wide, then narrowed down.',
    tip: 'Start with an open question, then follow up with focused ones.',
    turns: 'Your first open question',
  },
  'Closing summary': {
    good: 'You closed with a summary.',
    tip: 'Before you finish, sum up what you heard and ask if anything is missing.',
    turns: 'Your summary',
  },
  'Responding to emotional clues': {
    good: 'You picked up on how the patient felt.',
    tip: 'When the patient sounds worried, name it before you move on.',
    turns: 'Where the patient showed emotion',
  },
}

const score = (n: number) =>
  (Number.isInteger(n) ? String(n) : n.toFixed(1)) + ' / 5'

function DimensionRow({
  dimension: d,
  turns,
}: {
  dimension: Dimension
  turns: Turns
}) {
  const text = DIMENSION_TEXT[d.name]
  const shown = [...new Set(d.evidence)]
    .map((id) => turns.get(id))
    .filter((t): t is ReviewTurn => !!t)
  return (
    <li className="sm-dim">
      <span className="sm-dim-name">{d.name}</span>
      <span className="mono sm-dim-score">{score(d.score)}</span>
      {text &&
        (d.score >= 4 ? (
          <p>{text.good}</p>
        ) : (
          <p>
            <b>Try this</b> {text.tip}
          </p>
        ))}
      {text && shown.length > 0 && (
        <details className="sm-opened">
          <summary>
            {text.turns}
            <ChevronDown className="chevron" size={14} aria-hidden="true" />
          </summary>
          <ul className="sm-dim-turns">
            {shown.map((t) => (
              <li key={t.id}>
                <span className="mono">Turn {t.number}</span>
                <span>{t.question ? '“' + t.question + '”' : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )
}

function Efficiency({ report }: { report: Grade }) {
  const { useful, redundant, scoredQuestions } = report.metrics
  return (
    <li className="sm-dim">
      <span className="sm-dim-name">Efficiency</span>
      <span className="mono sm-dim-score">
        {Math.round(report.efficiency)}%
      </span>
      <p>
        {useful} of {scoredQuestions}{' '}
        {scoredQuestions === 1 ? 'question' : 'questions'} brought out something
        new
        {redundant > 0 && `, ${redundant} asked for something you already knew`}
        .
      </p>
    </li>
  )
}

// How many opportunity cards a skill shows before "N more to try".
const FIRST_CARDS = 2

function Area({
  area,
  report,
  turns,
  patient,
}: {
  area: SkillArea
  report: Grade
  turns: Turns
  patient: string
}) {
  const found = [...area.found].sort(
    (a, b) =>
      (firstTurn(a, turns) ?? Infinity) - (firstTurn(b, turns) ?? Infinity),
  )
  // Critical gaps always show; the rest fill up to a few cards and fold away.
  const shown = Math.max(area.critical, FIRST_CARDS)
  const first = area.missed.slice(0, shown)
  const rest = area.missed.slice(shown)
  return (
    <details
      className={'sm-area' + (area.inSession ? '' : ' sm-area-off')}
      open={area.open}
    >
      <summary>
        <span className="sm-area-name">
          {area.name}
          {area.critical > 0 && (
            <span className="chip critical">
              {area.critical} critical missed
            </span>
          )}
          {area.deflected > 0 && (
            <span className="chip warn">
              {area.deflected} deflection accepted
            </span>
          )}
        </span>
        {area.inSession ? (
          <>
            <span className="db-segments" aria-hidden="true">
              {area.segments.map((hit, i) => (
                <span key={i} className={hit ? 'hit' : 'miss'} />
              ))}
            </span>
            <span className="mono db-topic-count">{area.count}</span>
          </>
        ) : (
          <span className="sm-area-none">Not part of this session</span>
        )}
        <ChevronDown className="chevron" size={16} aria-hidden="true" />
      </summary>
      <div className="sm-area-body">
        <p className="sm-area-explain">{area.explanation}</p>
        {area.kind === 'facts' && (
          <>
            {(found.length > 0 || area.extra.length > 0) && (
              <div>
                <h3>What you uncovered</h3>
                <ul className="sm-found">
                  {found.map((f) => (
                    <FoundLine
                      key={f.id}
                      fact={f}
                      turns={turns}
                      patient={patient}
                    />
                  ))}
                  {area.extra.map((f) => (
                    <FoundLine
                      key={f.id}
                      fact={f}
                      extra
                      turns={turns}
                      patient={patient}
                    />
                  ))}
                </ul>
              </div>
            )}
            {area.missed.length > 0 && (
              <div>
                <h3>Opportunities for next time</h3>
                <ul className="db-missed">
                  {first.map((f) => (
                    <Opportunity
                      key={f.id}
                      fact={f}
                      area={area}
                      turns={turns}
                      patient={patient}
                    />
                  ))}
                </ul>
                {rest.length > 0 && (
                  <details className="sm-more">
                    <summary>
                      {rest.length} more to try
                      <ChevronDown
                        className="chevron"
                        size={16}
                        aria-hidden="true"
                      />
                    </summary>
                    <ul className="db-missed">
                      {rest.map((f) => (
                        <Opportunity
                          key={f.id}
                          fact={f}
                          area={area}
                          turns={turns}
                          patient={patient}
                        />
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
            {area.inSession && !area.missed.length && (
              <p className="sm-area-done">
                You uncovered everything here. Well done.
              </p>
            )}
            {!area.inSession && !area.extra.length && (
              <p className="sm-area-done">
                This quick round did not cover this skill.
              </p>
            )}
          </>
        )}
        {area.kind === 'dimensions' && (
          <ul className="sm-dims">
            {area.dimensions.map((d) => (
              <DimensionRow key={d.name} dimension={d} turns={turns} />
            ))}
            {area.id === 'structure' && <Efficiency report={report} />}
          </ul>
        )}
      </div>
    </details>
  )
}

export function FindingsBySkill({
  areas,
  report,
  turns,
  patient,
}: {
  areas: SkillArea[]
  report: Grade
  turns: Turns
  patient: string
}) {
  return (
    <section className="db-section" aria-labelledby="db-areas">
      <div className="sm-areas-head">
        <h2 id="db-areas">Findings by skill</h2>
        <p>
          What you uncovered, and what to try next time. Open a skill to see the
          turns behind it.
        </p>
      </div>
      <div className="sm-areas">
        {areas.map((a) => (
          <Area
            key={a.id}
            area={a}
            report={report}
            turns={turns}
            patient={patient}
          />
        ))}
      </div>
    </section>
  )
}
