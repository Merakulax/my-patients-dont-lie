'use client'

import { useEffect, useRef, useState } from 'react'
import type { Grade } from '../../shared/session'
import {
  SKILLS,
  type SessionChange,
  type SkillChange,
  type SkillId,
} from '../../student/model'
import { ChevronDown } from 'lucide-react'
import { Explain } from '../explain'

// Shared by the reveal (animated) and the debrief (at rest).

export const RINGS = [
  {
    key: 'coverage',
    name: 'History',
    color: 'var(--stage-accent)',
    radius: 86,
    explanation:
      'How much of the target for this visit you uncovered. The target is what the time allows: every critical finding, plus the most important others.',
  },
  {
    key: 'communication',
    name: 'Communication',
    color: 'var(--stage-listen)',
    radius: 67,
    explanation:
      'How you opened, asked and closed, from up to five observed behaviours.',
  },
  {
    key: 'efficiency',
    name: 'Efficiency',
    color: 'var(--stage-ink-2)',
    radius: 48,
    explanation: 'Share of your questions that brought out something new.',
  },
] as const

// "Why it counts" lines exist only where a source was read
// (docs/design/evidence-for-student-model.md, section 2.2).
const WHY: Partial<Record<SkillId, string>> = {
  rapport:
    'Why it counts: not wanting to be judged or lectured is the top reason patients hold things back (Levy 2019).',
  perspective:
    'Why it counts: unvoiced worries and theories were linked to every problem consultation in a GP study (Barry 2000).',
}

export function skillInfo(id: SkillId) {
  const skill = SKILLS.find((s) => s.id === id)!
  const why = WHY[id]
  return {
    name: skill.name,
    explanation: why ? `${skill.explanation} ${why}` : skill.explanation,
  }
}

export const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, t), 3)

const clamp = (n: number) => Math.max(0, Math.min(100, n))

// fills: 0..1 per ring (how far each ring has drawn its own value).
// A ring that is drawn to 100% glows; `glow` lights every ring at once.
export function RingsSvg({
  report,
  fills = [1, 1, 1],
  showOverall = true,
  glow = false,
  className,
  bonus,
}: {
  report: Pick<Grade, 'coverage' | 'communication' | 'efficiency' | 'overall'>
  // Points a finished quiz added on top of the interview score.
  bonus?: number
  fills?: number[]
  showOverall?: boolean
  glow?: boolean
  className?: string
}) {
  const label = `Overall ${report.overall} percent${bonus !== undefined ? `, plus ${bonus} quiz bonus points` : ''}. History ${report.coverage}, communication ${report.communication}, efficiency ${report.efficiency}.`
  return (
    <svg
      viewBox="0 0 200 200"
      width="188"
      height="188"
      role="img"
      aria-label={label}
      shapeRendering="geometricPrecision"
      className={
        'sm-ring-svg' +
        (glow ? ' glow' : '') +
        (bonus !== undefined ? ' has-bonus' : '') +
        (className ? ' ' + className : '')
      }
    >
      {RINGS.map((ring, i) => {
        const c = 2 * Math.PI * ring.radius
        const value = clamp(report[ring.key])
        const length = (c * value * fills[i]) / 100
        const full = value >= 100 && fills[i] >= 1
        return (
          <g key={ring.key} style={{ color: ring.color }}>
            <circle
              className="track"
              cx="100"
              cy="100"
              r={ring.radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="15"
            />
            <circle
              className={'arc' + (full ? ' full' : '')}
              cx="100"
              cy="100"
              r={ring.radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="15"
              strokeLinecap="round"
              strokeDasharray={`${length} ${c}`}
              opacity={length > 0.5 ? 1 : 0}
            />
          </g>
        )
      })}
      <g className={'sm-overall' + (showOverall ? ' shown' : '')}>
        {/* With a quiz bonus the stack moves up, so all three lines stay
            inside the innermost ring. */}
        <text x="100" y={bonus === undefined ? 108 : 100}>
          {report.overall}
        </text>
        <text className="unit" x="100" y={bonus === undefined ? 124 : 114}>
          OVERALL
        </text>
        {bonus !== undefined && (
          <text className="unit bonus" x="100" y="127">
            +{bonus} QUIZ
          </text>
        )}
      </g>
    </svg>
  )
}

export type FindingCount = {
  found: number
  total: number
  // Set by reports that measure against a target for the visit's time.
  target?: number
  targetFound?: number
}

// "4 of 8 target findings", and "+2 more" for findings beyond the target.
// Reports from before the target existed keep "4 of 13 findings".
export function findingsLine(f: FindingCount) {
  if (f.target === undefined || f.targetFound === undefined)
    return `${f.found} of ${f.total} findings`
  const extra = f.found - f.targetFound
  return (
    `${f.targetFound} of ${f.target} target findings` +
    (extra > 0 ? `, +${extra} more` : '')
  )
}

export function RingsLegend({
  report,
  findings,
  counts,
  landed = [true, true, true],
}: {
  report: Pick<Grade, 'coverage' | 'communication' | 'efficiency'>
  findings: FindingCount
  counts?: number[]
  landed?: boolean[]
}) {
  const sub = [
    findingsLine(findings),
    'How you talked',
    'Questions that uncovered new info',
  ]
  return (
    <ul className="sm-legend">
      {RINGS.map((ring, i) => (
        <li key={ring.key} className={landed[i] ? 'landed' : undefined}>
          <i style={{ background: ring.color }} />
          <span>
            {ring.name}
            <Explain label={ring.name} text={ring.explanation} tone="stage" />
          </span>
          <b className="mono">{counts ? counts[i] : report[ring.key]}%</b>
          <small>{sub[i]}</small>
        </li>
      ))}
    </ul>
  )
}

export function Delta({ change }: { change: SkillChange }) {
  const d = change.after - change.before
  if (change.evidence === null)
    return <span className="sm-delta none" aria-hidden="true" />
  const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'same'
  const text = d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0'
  return (
    <span className={'sm-delta ' + cls} aria-label={`change ${text}`}>
      {text}
    </span>
  )
}

// The filled bar is the shown level; a tinted segment covers the distance to
// the old level and a thin line marks where the student started.
export function SkillBar({ before, shown }: { before: number; shown: number }) {
  const low = Math.min(before, shown)
  const high = Math.max(before, shown)
  return (
    <span className="sm-bar" aria-hidden="true">
      <i className="sm-fill" style={{ width: `${clamp(low)}%` }} />
      <i
        className={shown >= before ? 'sm-gain' : 'sm-loss'}
        style={{ left: `${clamp(low)}%`, width: `${clamp(high - low)}%` }}
      />
      <b style={{ left: `calc(${clamp(before)}% - 1px)` }} />
    </span>
  )
}

function SkillHead({
  change,
  level,
  delta,
  tone = 'paper',
}: {
  change: SkillChange
  level: React.ReactNode
  delta: React.ReactNode
  tone?: 'paper' | 'stage'
}) {
  const info = skillInfo(change.skill)
  return (
    <>
      <span className="sm-skill-name">
        {info.name}
        <Explain label={info.name} text={info.explanation} tone={tone} />
      </span>
      <span className="sm-skill-level">
        {change.evidence === null && (
          <small className="sm-unpractised">Not practised</small>
        )}
        <span className="sm-level-num">{level}</span>
        {delta}
      </span>
    </>
  )
}

function defaultOpen(changes: SkillChange[]) {
  const moved = changes.filter((c) => c.evidence !== null)
  const drops = moved.filter((c) => c.after < c.before)
  const pick = drops.length
    ? drops.reduce((a, b) => (b.after - b.before < a.after - a.before ? b : a))
    : moved
        .filter((c) => c.after > c.before)
        .reduce<SkillChange | null>(
          (a, b) => (!a || b.after - b.before > a.after - a.before ? b : a),
          null,
        )
  return pick?.skill ?? null
}

// At rest, on the debrief. Each row opens to its reasons.
export function SkillRows({
  change,
  openFirst = true,
}: {
  change: SessionChange
  openFirst?: boolean
}) {
  const open = openFirst ? defaultOpen(change.changes) : null
  return (
    <ul className="sm-skills sm-levels-list">
      {change.changes.map((c) => (
        <li key={c.skill}>
          <details open={c.skill === open || undefined}>
            <summary className="sm-skill">
              <SkillHead
                change={c}
                level={c.after}
                delta={<Delta change={c} />}
              />
              <ChevronDown className="chevron" size={16} aria-hidden="true" />
              <SkillBar before={c.before} shown={c.after} />
            </summary>
            {c.reasons.length > 0 ? (
              <ul className="sm-reasons">
                {c.reasons.map((r, i) => (
                  <li key={i}>
                    <span className={r.sign === '+' ? 'plus' : 'minus'}>
                      {r.sign === '+' ? '+' : '−'}
                    </span>
                    <span>{r.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sm-reasons-none">
                {c.evidence === null
                  ? 'You did not get to this area in this visit, so your level stayed the same.'
                  : 'Nothing stood out either way.'}
              </p>
            )}
          </details>
        </li>
      ))}
    </ul>
  )
}

// Levels only, for a session too short to update them.
export function SkillLevels({
  levels,
  tone = 'paper',
}: {
  levels: Record<SkillId, number>
  tone?: 'paper' | 'stage'
}) {
  return (
    <ul className="sm-skills sm-levels-list">
      {SKILLS.map((s) => {
        const info = skillInfo(s.id)
        return (
          <li key={s.id} className="sm-static">
            <div className="sm-skill">
              <span className="sm-skill-name">
                {info.name}
                <Explain
                  label={info.name}
                  text={info.explanation}
                  tone={tone}
                />
              </span>
              <span className="sm-skill-level">
                <span className="sm-level-num">{levels[s.id]}</span>
                <span className="sm-delta none" aria-hidden="true" />
              </span>
              <SkillBar before={levels[s.id]} shown={levels[s.id]} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

// Counts a number from `from` to `to` once `run` turns true.
export function useCount(from: number, to: number, run: boolean, ms: number) {
  const [value, setValue] = useState(run && ms === 0 ? to : from)
  const frame = useRef(0)
  useEffect(() => {
    if (!run) {
      setValue(from)
      return
    }
    if (ms === 0) {
      setValue(to)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const t = (now - start) / ms
      setValue(Math.round(from + (to - from) * easeOut(t)))
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [from, to, run, ms])
  return value
}

// One row of the reveal: sits at the old level until `active`, then moves.
export function RisingSkill({
  change,
  active,
  ms,
}: {
  change: SkillChange
  active: boolean
  ms: number
}) {
  const level = useCount(change.before, change.after, active, ms)
  return (
    <li className={'sm-rise' + (active ? ' active' : '')}>
      <div className="sm-skill" style={{ ['--rise-ms' as string]: `${ms}ms` }}>
        <SkillHead
          change={change}
          level={level}
          tone="stage"
          delta={
            active ? (
              <Delta change={change} />
            ) : (
              <span className="sm-delta none" aria-hidden="true" />
            )
          }
        />
        <SkillBar
          before={change.before}
          shown={active ? change.after : change.before}
        />
      </div>
    </li>
  )
}

export type NextLessonView = {
  portrait: string
  title: string
  skill: string
  weakest: boolean
}

export function NextLesson({
  next,
  onNext,
}: {
  next: NextLessonView
  onNext: () => void
}) {
  return (
    <section className="sm-next" aria-labelledby="sm-next-title">
      <img src={next.portrait} alt="" />
      <div>
        <span className="eyebrow">Next case</span>
        <strong id="sm-next-title">{next.title}</strong>
        <p>
          Builds <b>{next.skill}</b>
          {next.weakest
            ? ', your biggest room to grow.'
            : ', where you have room to grow.'}
        </p>
      </div>
      <button className="primary" onClick={onNext}>
        Start next case
      </button>
    </section>
  )
}
