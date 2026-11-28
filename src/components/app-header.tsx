'use client'

import { CircleHelp } from 'lucide-react'

export function AppHeader({
  onOpenGuide,
  guideLabel = 'Session guide',
}: {
  onOpenGuide: () => void
  guideLabel?: string
}) {
  return (
    <header className="mast">
      <div className="mast-inner">
        <div className="brand">
          <img src="/icon.svg" alt="" />
          Rounds
        </div>
        <button
          className="guide-link"
          aria-label={guideLabel}
          onClick={onOpenGuide}
        >
          <CircleHelp size={20} aria-hidden="true" />
          <span className="guide-tip" aria-hidden="true">
            Guide
          </span>
        </button>
      </div>
    </header>
  )
}
