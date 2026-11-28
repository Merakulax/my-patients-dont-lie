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
        <button className="guide-link" onClick={onOpenGuide}>
          <CircleHelp size={17} /> {guideLabel}
        </button>
      </div>
    </header>
  )
}
