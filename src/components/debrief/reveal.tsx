'use client'

import { useEffect, useRef, useState } from 'react'
import type { Grade } from '../../shared/session'
import {
  skillForCategory,
  type SessionChange,
  type SkillId,
} from '../../student/model'
import {
  easeOut,
  RingsLegend,
  type FindingCount,
  RingsSvg,
  RisingSkill,
  RINGS,
  SkillLevels,
  skillInfo,
  type NextLessonView,
} from './progress'
import { summarize, tryNext } from './summary'

// Step 1 timing: "Interview complete" first, then the rings fill one by one.
const INTRO_MS = 900
const RING_MS = 750
const GAP_MS = 160
const RINGS_DONE =
  INTRO_MS + RINGS.length * RING_MS + (RINGS.length - 1) * GAP_MS
// Step 2 timing: one bar after another, then the verdict.
const SKILL_LEAD_MS = 300
const SKILL_MS = 450
const FADE_MS = 320

export function skillsHeading(change: SessionChange) {
  const count = (n: number) => `${n} ${n === 1 ? 'skill' : 'skills'}`
  const up = change.changes.filter((c) => c.after > c.before).length
  const down = change.changes.filter((c) => c.after < c.before).length
  if (up) return `${count(up)} grew`
  // Never call a drop "steady".
  return down ? `${count(down)} dipped this time` : 'Your skills held steady'
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

// Milliseconds since mount, driven by animation frames until `until`.
function useElapsed(until: number, still: boolean) {
  const [elapsed, setElapsed] = useState(still ? until : 0)
  useEffect(() => {
    if (still) {
      setElapsed(until)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = now - start
      setElapsed(Math.min(t, until))
      if (t < until) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [until, still])
  return elapsed
}

type Step = 'rings' | 'skills' | 'takeaways'
const ORDER = ['rings', 'skills', 'takeaways', 'debrief']

// Full-screen reveal between the interview and the debrief:
// rings, then skills, then the top takeaways. Skip always goes to the debrief.
export function Reveal({
  report,
  patient,
  change,
  levels,
  next,
  onNext,
  onDone,
  bonus,
}: {
  report: Grade
  // Points the quiz added, shown under the overall score.
  bonus?: number
  patient: { name: string; age: number | null }
  change: SessionChange | undefined
  levels?: Record<SkillId, number>
  next?: NextLessonView
  onNext?: () => void
  onDone: () => void
}) {
  const tooShort = !change && report.metrics.questions < 3
  const steps: Step[] = [
    'rings',
    ...(change || tooShort ? (['skills'] as Step[]) : []),
    'takeaways',
  ]
  const [index, setIndex] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const [still] = useState(prefersReducedMotion)
  const heading = useRef<HTMLHeadingElement>(null)
  const step = steps[Math.min(index, steps.length - 1)]
  useEffect(() => {
    heading.current?.focus()
  }, [step])
  useEffect(() => {
    // The page behind stays still while the reveal is up.
    const body = document.body.style
    const before = body.overflow
    body.overflow = 'hidden'
    return () => {
      body.overflow = before
    }
  }, [])
  const leave = (then: () => void) => {
    if (still) return then()
    setLeaving(true)
    window.setTimeout(then, FADE_MS)
  }
  const advance = () => setIndex((i) => i + 1)
  const summary = summarize(report)
  return (
    <div
      className={
        'rv' +
        (step === 'takeaways' ? ' rv-paper' : '') +
        (leaving ? ' leaving' : '')
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="rv-title"
    >
      <div className="rv-top">
        <ol
          className="rv-progress"
          aria-label={`Step ${ORDER.indexOf(step) + 1} of 4`}
        >
          {ORDER.map((name, i) => (
            <li
              key={name}
              className={i <= ORDER.indexOf(step) ? 'done' : undefined}
            />
          ))}
        </ol>
        <button className="rv-skip" onClick={() => leave(onDone)}>
          Skip
        </button>
      </div>
      <div className="rv-body" key={step}>
        {step === 'rings' && (
          <RingsStep
            report={report}
            patient={patient}
            found={summary}
            still={still}
            heading={heading}
            onContinue={advance}
            bonus={bonus}
          />
        )}
        {step === 'skills' && (
          <SkillsStep
            change={change}
            levels={levels}
            still={still}
            heading={heading}
            onContinue={advance}
          />
        )}
        {step === 'takeaways' && (
          <TakeawaysStep
            report={report}
            change={change}
            summary={summary}
            heading={heading}
            next={next}
            onNext={onNext && (() => leave(onNext))}
            onDebrief={() => leave(onDone)}
          />
        )}
      </div>
    </div>
  )
}

function RingsStep({
  report,
  patient,
  found,
  still,
  heading,
  onContinue,
  bonus,
}: {
  report: Grade
  bonus?: number
  patient: { name: string; age: number | null }
  found: FindingCount
  still: boolean
  heading: React.RefObject<HTMLHeadingElement | null>
  onContinue: () => void
}) {
  const elapsed = useElapsed(RINGS_DONE + 200, still)
  const fills = RINGS.map((_, i) =>
    easeOut(Math.max(0, elapsed - INTRO_MS - i * (RING_MS + GAP_MS)) / RING_MS),
  )
  const values = [report.coverage, report.communication, report.efficiency]
  const counts = values.map((v, i) => Math.round(v * fills[i]))
  const done = elapsed >= RINGS_DONE
  const q = report.metrics.questions
  return (
    <section className="rv-step rv-rings">
      <h1 id="rv-title" ref={heading} tabIndex={-1} className="rv-hero">
        Interview complete
      </h1>
      <p className="rv-sub">
        {patient.name}
        {patient.age !== null && ', ' + patient.age} · {q}{' '}
        {q === 1 ? 'question' : 'questions'}
      </p>
      <div
        className={'rv-rings-row' + (elapsed >= INTRO_MS - 250 ? ' in' : '')}
      >
        <RingsSvg
          report={report}
          fills={fills}
          showOverall={done}
          glow={done}
          bonus={bonus}
        />
        <RingsLegend
          report={report}
          findings={found}
          counts={counts}
          landed={fills.map((f) => f >= 1)}
        />
      </div>
      <button className="primary rv-go" onClick={onContinue}>
        Continue
      </button>
    </section>
  )
}

function SkillsStep({
  change,
  levels,
  still,
  heading,
  onContinue,
}: {
  change: SessionChange | undefined
  levels?: Record<SkillId, number>
  still: boolean
  heading: React.RefObject<HTMLHeadingElement | null>
  onContinue: () => void
}) {
  const rows = change?.changes.length ?? 0
  const until = SKILL_LEAD_MS + rows * SKILL_MS + 150
  const elapsed = useElapsed(until, still)
  const landed = elapsed >= until
  return (
    <section className="rv-step rv-skills">
      <h1 id="rv-title" ref={heading} tabIndex={-1} className="rv-eyebrow">
        Your skills
      </h1>
      <p
        className={'rv-verdict' + (landed || !change ? ' in' : '')}
        aria-live="polite"
      >
        {change
          ? landed
            ? skillsHeading(change)
            : ' '
          : 'Too short to update your skills'}
      </p>
      {!change && (
        <p className="rv-sub">
          Ask at least three questions and your skills move after the next
          interview.
        </p>
      )}
      <div className="rv-skill-card">
        {change ? (
          <ul className="sm-skills">
            {change.changes.map((c, i) => (
              <RisingSkill
                key={c.skill}
                change={c}
                ms={still ? 0 : SKILL_MS}
                active={elapsed >= SKILL_LEAD_MS + i * SKILL_MS}
              />
            ))}
          </ul>
        ) : (
          levels && <SkillLevels levels={levels} tone="stage" />
        )}
        <p className="rv-note">Tick marks your previous level</p>
      </div>
      <button className="primary rv-go" onClick={onContinue}>
        See key takeaways
      </button>
    </section>
  )
}

type Takeaway = {
  kind: 'strength' | 'gap'
  // Strength: the skill or finding. Gap: the question to ask next time.
  title: string
  body: string
  // Gap only: the topic it belongs to, and the finding it would have opened.
  topic?: string
  missed?: string
}

// One strength and up to two of the most important gaps, all from the report.
// A gap leads with the question to try; the hidden finding stays folded away,
// since out of context it reads like a spoiler rather than advice.
export function takeaways(
  report: Grade,
  change: SessionChange | undefined,
  summary: ReturnType<typeof summarize>,
): Takeaway[] {
  const out: Takeaway[] = []
  const best = change?.changes
    .filter((c) => c.after > c.before && c.reasons.some((r) => r.sign === '+'))
    .sort((a, b) => b.after - b.before - (a.after - a.before))[0]
  if (best)
    out.push({
      kind: 'strength',
      title: skillInfo(best.skill).name,
      body: best.reasons.find((r) => r.sign === '+')!.text,
    })
  else {
    const found = report.facts.find((f) => f.critical && f.revealedAt !== null)
    if (found)
      out.push({
        kind: 'strength',
        title: 'You found a key finding',
        body: found.truth,
      })
  }
  for (const f of summary.missedFacts.slice(0, 2)) {
    // The skill name, not the report's category group ("Red flags").
    const skill = skillForCategory(f.category)
    const topic = skill ? skillInfo(skill).name : f.group
    const next = tryNext(f, topic.toLowerCase())
    out.push({
      kind: 'gap',
      title: next.text,
      body: next.eyebrow,
      topic,
      missed: f.truth,
    })
  }
  return out
}

function TakeawaysStep({
  report,
  change,
  summary,
  heading,
  next,
  onNext,
  onDebrief,
}: {
  report: Grade
  change: SessionChange | undefined
  summary: ReturnType<typeof summarize>
  heading: React.RefObject<HTMLHeadingElement | null>
  next?: NextLessonView
  onNext?: () => void
  onDebrief: () => void
}) {
  const cards = takeaways(report, change, summary)
  return (
    <section className="rv-step rv-takeaways">
      <span className="eyebrow">The case</span>
      <h1 id="rv-title" ref={heading} tabIndex={-1} className="rv-case">
        {report.diagnosis}
      </h1>
      <ul className="rv-cards">
        {cards.map((c, i) => (
          <li
            key={i}
            className={'rv-card ' + c.kind}
            style={{ animationDelay: `${120 + i * 120}ms` }}
          >
            <span className="rv-card-kind">
              {c.kind === 'strength' ? 'Went well' : 'Next time'}
              {c.topic && <span className="rv-card-topic"> · {c.topic}</span>}
            </span>
            {c.kind === 'gap' && c.body && (
              <span className="rv-try">{c.body}</span>
            )}
            <strong>{c.title}</strong>
            {c.kind === 'strength' && c.body && <p>{c.body}</p>}
            {c.missed && (
              <details className="rv-missed">
                <summary>What this would have opened</summary>
                <p>{c.missed}</p>
              </details>
            )}
          </li>
        ))}
      </ul>
      {next && (
        <p className="rv-next-line">
          Next: {next.title}. Builds <b>{next.skill}</b>.
        </p>
      )}
      <div className="rv-actions">
        {onNext && (
          <button className="primary" onClick={onNext}>
            Start next case
          </button>
        )}
        <button className="secondary" onClick={onDebrief}>
          Full debrief
        </button>
      </div>
    </section>
  )
}
