'use client'

import { Info } from 'lucide-react'
import { useId, useState } from 'react'

// A small info button beside a name. Shows one sentence on hover, on keyboard
// focus and on tap. Escape closes it.
export function Explain({
  label,
  text,
  tone = 'paper',
}: {
  label: string
  text: string
  tone?: 'paper' | 'stage'
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <span
      className={'explain' + (tone === 'stage' ? ' explain-stage' : '')}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="explain-button"
        aria-label={`About ${label}`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          // A tap inside a label must not also pick the radio it belongs to.
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation()
            setOpen(false)
          }
        }}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open && (
        <span role="tooltip" id={id} className="explain-pop">
          {text}
        </span>
      )}
    </span>
  )
}
