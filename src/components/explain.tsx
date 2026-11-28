'use client'

import { Info } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// Explains a name in one sentence on hover, on keyboard focus and on tap.
// Escape closes it. With children, the whole row is the trigger and there is
// no icon; without, a small info button sits beside the name.
export function Explain({
  label,
  text,
  tone = 'paper',
  children,
}: {
  label: string
  text: string
  tone?: 'paper' | 'stage'
  children?: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  // Keep the popover inside the window: shift it left near the right edge.
  useLayoutEffect(() => {
    const b = button.current?.getBoundingClientRect()
    const p = pop.current
    if (!open || !b || !p) return
    const room = document.documentElement.clientWidth - 8
    const left = Math.max(8, Math.min(b.left - 8, room - p.offsetWidth))
    p.style.left = `${left - b.left}px`
  }, [open])
  return (
    <span
      className={
        'explain' +
        (children ? ' explain-row' : '') +
        (tone === 'stage' ? ' explain-stage' : '')
      }
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={button}
        type="button"
        className={children ? 'explain-trigger' : 'explain-button'}
        aria-label={children ? undefined : `About ${label}`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          // Focus has usually opened it already; a tap elsewhere closes it again.
          // A tap inside a label must not also pick the radio it belongs to.
          e.preventDefault()
          e.stopPropagation()
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation()
            setOpen(false)
          }
        }}
      >
        {children ?? <Info size={14} aria-hidden="true" />}
      </button>
      {open && (
        <span role="tooltip" id={id} ref={pop} className="explain-pop">
          {text}
        </span>
      )}
    </span>
  )
}
