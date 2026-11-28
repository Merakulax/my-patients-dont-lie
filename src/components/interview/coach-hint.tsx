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
const FADE_MS = 700

type Props = {
  session: Snapshot | null
  focus: SkillId[]
  model: StudentModel
  exam: boolean
}

function shownFor(id: string) {
  try {
    return JSON.parse(sessionStorage.getItem(SHOWN_KEY) ?? '[]').includes(id)
  } catch {
    return false
  }
}

function markShown(id: string) {
  try {
    const list = JSON.parse(sessionStorage.getItem(SHOWN_KEY) ?? '[]')
    sessionStorage.setItem(
      SHOWN_KEY,
      JSON.stringify([id, ...(Array.isArray(list) ? list : [])].slice(0, 20)),
    )
  } catch {}
}

// One faint line above the composer, at most once per interview. It fades on
// its own, can be dismissed and never covers the patient. The slot keeps its
// height so the composer does not move when the hint comes and goes.
export function CoachHint({ session, focus, model, exam }: Props) {
  const [hint, setHint] = useState<Hint | null>(null)
  const [state, setState] = useState<'in' | 'out'>('in')
  const [debug, setDebug] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const id = session?.id
  const coach = session?.coach
  useEffect(() => {
    setDebug(new URLSearchParams(location.search).get('debug') === '1')
  }, [])
  const schedule = useCallback((ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setState('out')
      timer.current = setTimeout(() => setHint(null), FADE_MS)
    }, ms)
  }, [])
  const show = useCallback(
    (next: Hint | null) => {
      if (!next || !id) return
      markShown(id)
      setHint(next)
      setState('in')
      schedule(VISIBLE_MS)
    },
    [id, schedule],
  )
  useEffect(() => () => clearTimeout(timer.current), [])
  // A new interview starts without a hint on screen.
  useEffect(() => {
    clearTimeout(timer.current)
    setHint(null)
  }, [id])
  // With ?debug=1 the hint comes after the first question and does not wait
  // for an untouched skill, so the demo always shows one.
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
  const dismiss = useCallback(() => {
    clearTimeout(timer.current)
    setState('out')
    timer.current = setTimeout(() => setHint(null), FADE_MS)
  }, [])
  // Once the student acts on the hint, it has done its job and leaves.
  const gap = hint && coach?.gaps[hint.skill]
  const done = !!hint && state === 'in' && gap?.text !== hint.text
  useEffect(() => {
    if (done) dismiss()
  }, [done, dismiss])
  return (
    <div className="coach-slot">
      {hint && (
        <p
          className={'coach-hint coach-' + state}
          role="status"
          data-skill={hint.skill}
          onMouseEnter={() => clearTimeout(timer.current)}
          onMouseLeave={() => state === 'in' && schedule(5000)}
          onFocus={() => clearTimeout(timer.current)}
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
            onClick={dismiss}
          >
            <X size={13} />
          </button>
        </p>
      )}
    </div>
  )
}
