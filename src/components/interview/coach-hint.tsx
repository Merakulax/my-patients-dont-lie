'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Lightbulb, X } from 'lucide-react'
import type { Snapshot } from '@/shared/session'
import { chooseHint, HINT_AFTER_QUESTIONS, type Hint } from '@/student/hint'
import type { SkillId, StudentModel } from '@/student/model'

// The debug drawer fires this to show the hint at once, for the pitch demo.
export const FORCE_HINT_EVENT = 'rounds:coach-hint'
const SHOWN_KEY = 'rounds.hint.shown.v1'
const VISIBLE_MS = 14000
const RESUME_MS = 5000
const FADE_MS = 700

type Props = {
  session: Snapshot | null
  focus: SkillId[]
  model: StudentModel
  exam: boolean
}

// Interviews that already had their hint. Kept in memory as well, so a
// blocked sessionStorage still allows only one hint per interview.
const shownHere = new Set<string>()

function shownFor(id: string) {
  if (shownHere.has(id)) return true
  try {
    return JSON.parse(sessionStorage.getItem(SHOWN_KEY) ?? '[]').includes(id)
  } catch {
    return false
  }
}

function markShown(id: string) {
  shownHere.add(id)
  try {
    const list = JSON.parse(sessionStorage.getItem(SHOWN_KEY) ?? '[]')
    sessionStorage.setItem(
      SHOWN_KEY,
      JSON.stringify([id, ...(Array.isArray(list) ? list : [])].slice(0, 20)),
    )
  } catch {}
}

// One faint line above the composer, at most once per interview. It fades on
// its own, pauses while pointed at or focused, can be dismissed and never
// covers the patient. The slot keeps its height so the composer never moves.
export function CoachHint({ session, focus, model, exam }: Props) {
  const [hint, setHint] = useState<Hint | null>(null)
  const [phase, setPhase] = useState<'in' | 'out'>('in')
  const [paused, setPaused] = useState(false)
  // How long the hint stays once nothing holds it; set again on each resume.
  const [stay, setStay] = useState({ ms: VISIBLE_MS })
  const [debug, setDebug] = useState(false)
  const lastId = useRef<string | undefined>(undefined)
  const id = session?.id
  const coach = session?.coach
  useEffect(() => {
    setDebug(new URLSearchParams(location.search).get('debug') === '1')
  }, [])
  const show = useCallback(
    (next: Hint | null) => {
      if (!next || !id) return
      markShown(id)
      setHint(next)
      setPhase('in')
      setPaused(false)
      setStay({ ms: VISIBLE_MS })
    },
    [id],
  )
  const dismiss = useCallback(() => setPhase('out'), [])
  // A different interview starts without a hint. Only a real change of
  // interview clears it, so a Strict Mode re-run keeps the hint it just showed.
  useEffect(() => {
    if (lastId.current !== undefined && lastId.current !== id) setHint(null)
    lastId.current = id
  }, [id])
  // The timers follow the state, so a remount never leaves one behind.
  useEffect(() => {
    if (!hint || phase !== 'in' || paused) return
    const t = setTimeout(() => setPhase('out'), stay.ms)
    return () => clearTimeout(t)
  }, [hint, phase, paused, stay])
  useEffect(() => {
    if (!hint || phase !== 'out') return
    const t = setTimeout(() => setHint(null), FADE_MS)
    return () => clearTimeout(t)
  }, [hint, phase])
  // With ?debug=1 the hint comes after the first question, and falls back to
  // any skill with a gap, so the demo always shows one.
  useEffect(() => {
    if (!id || !coach || exam || shownFor(id)) return
    if (coach.questions < (debug ? 1 : HINT_AFTER_QUESTIONS)) return
    show(chooseHint(model, focus, coach, debug))
  }, [id, coach, exam, debug, model, focus, show])
  useEffect(() => {
    const force = () =>
      show(chooseHint(model, focus, coach ?? { practised: [], gaps: {} }, true))
    window.addEventListener(FORCE_HINT_EVENT, force)
    return () => window.removeEventListener(FORCE_HINT_EVENT, force)
  }, [model, focus, coach, show])
  // Once the student acts on the hint, it has done its job and leaves.
  const done =
    !!hint && phase === 'in' && coach?.gaps[hint.skill]?.text !== hint.text
  useEffect(() => {
    if (done) dismiss()
  }, [done, dismiss])
  const hold = () => phase === 'in' && setPaused(true)
  const release = () => {
    if (phase !== 'in' || !paused) return
    setPaused(false)
    setStay({ ms: RESUME_MS })
  }
  return (
    // The live region is always in the page, so screen readers announce the
    // hint when it is filled in.
    <div className="coach-slot" role="status" aria-live="polite">
      {hint && (
        <p
          className={'coach-hint coach-' + phase}
          data-skill={hint.skill}
          onMouseEnter={hold}
          onMouseLeave={release}
          onFocus={hold}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              release()
          }}
        >
          <Lightbulb size={13} aria-hidden="true" className="coach-icon" />
          <span className="coach-text">
            <span className="coach-lead">{hint.lead}</span>{' '}
            <span aria-hidden="true">·</span>{' '}
            {hint.kind === 'ask' ? `“${hint.text}”` : hint.text}
          </span>
          <button
            type="button"
            className="coach-dismiss"
            aria-label="Dismiss hint"
            tabIndex={phase === 'in' ? 0 : -1}
            onClick={dismiss}
          >
            <X size={13} />
          </button>
        </p>
      )}
    </div>
  )
}
