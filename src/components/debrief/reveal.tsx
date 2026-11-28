'use client'

import { useEffect, useRef, useState } from 'react'
import type { Grade } from '../../shared/session'
import type { SessionChange } from '../../student/model'
import { Steps } from './header'
import { easeOut, RingsLegend, RingsSvg, RisingSkill, RINGS } from './progress'
import { summarize } from './summary'

// Ring timing: each ring fills in RING_MS, with a short pause between.
const LEAD_MS = 300
const RING_MS = 700
const GAP_MS = 180
const RINGS_DONE =
  LEAD_MS + RINGS.length * RING_MS + (RINGS.length - 1) * GAP_MS
// Skill timing: one row after another.
const SKILL_LEAD_MS = 350
const SKILL_MS = 450

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']

export function skillsHeading(change: SessionChange) {
  const up = change.changes.filter((c) => c.after > c.before).length
  if (!up) return 'Your skills held steady.'
  return `${WORDS[up]} ${up === 1 ? 'skill' : 'skills'} went up.`
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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

export function Reveal({
  report,
  patient,
  change,
  onDone,
}: {
  report: Grade
  patient: { name: string; age: number | null }
  change: SessionChange | undefined
  onDone: () => void
}) {
  const [step, setStep] = useState<1 | 2>(1)
  const [still] = useState(prefersReducedMotion)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [step])
  return (
    <>
      <Steps />
      {step === 1 ? (
        <RingsStep
          report={report}
          patient={patient}
          still={still}
          heading={heading}
          onNext={change ? () => setStep(2) : onDone}
          hasSkills={!!change}
          onSkip={onDone}
        />
      ) : (
        <SkillsStep
          change={change!}
          still={still}
          heading={heading}
          onDone={onDone}
        />
      )}
    </>
  )
}

function RingsStep({
  report,
  patient,
  still,
  heading,
  hasSkills,
  onNext,
  onSkip,
}: {
  report: Grade
  patient: { name: string; age: number | null }
  still: boolean
  heading: React.RefObject<HTMLHeadingElement | null>
  hasSkills: boolean
  onNext: () => void
  onSkip: () => void
}) {
  const elapsed = useElapsed(RINGS_DONE, still)
  const fills = RINGS.map((_, i) =>
    easeOut(Math.max(0, elapsed - LEAD_MS - i * (RING_MS + GAP_MS)) / RING_MS),
  )
  const values = [report.coverage, report.communication, report.efficiency]
  const counts = values.map((v, i) => Math.round(v * fills[i]))
  const landed = fills.map((f) => f >= 1)
  const done = elapsed >= RINGS_DONE
  const summary = summarize(report)
  return (
    <section
      className="sm-reveal sm-reveal-rings"
      aria-labelledby="sm-reveal-title"
    >
      <span className="eyebrow">
        Interview complete · {patient.name}
        {patient.age !== null && ', ' + patient.age}
      </span>
      <h1 id="sm-reveal-title" ref={heading} tabIndex={-1}>
        Here is how it went.
      </h1>
      <div className="sm-rings-row">
        <RingsSvg report={report} fills={fills} showOverall={done} />
        <RingsLegend
          report={report}
          findings={summary}
          counts={counts}
          landed={landed}
        />
      </div>
      <div className="sm-reveal-go">
        {hasSkills ? (
          <>
            <button className="primary" onClick={onNext}>
              Next: your skills
            </button>
            <button className="sm-skip" onClick={onSkip}>
              Skip to the debrief
            </button>
          </>
        ) : (
          <button className="primary" onClick={onNext}>
            See the full debrief
          </button>
        )}
      </div>
    </section>
  )
}

function SkillsStep({
  change,
  still,
  heading,
  onDone,
}: {
  change: SessionChange
  still: boolean
  heading: React.RefObject<HTMLHeadingElement | null>
  onDone: () => void
}) {
  const until = SKILL_LEAD_MS + change.changes.length * SKILL_MS
  const elapsed = useElapsed(until, still)
  return (
    <section
      className="sm-reveal sm-reveal-skills"
      aria-labelledby="sm-reveal-title"
    >
      <span className="eyebrow">Your skills after this session</span>
      <h1 id="sm-reveal-title" ref={heading} tabIndex={-1}>
        {skillsHeading(change)}
      </h1>
      <div className="db-card sm-levels">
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
        <p className="sm-levels-note">The line marks where you started.</p>
      </div>
      <div className="sm-reveal-go">
        <button className="primary" onClick={onDone}>
          See the full debrief
        </button>
      </div>
    </section>
  )
}
