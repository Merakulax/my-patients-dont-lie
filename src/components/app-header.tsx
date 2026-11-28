'use client'

import { CircleHelp } from 'lucide-react'

export function AppHeader({ onOpenGuide }: { onOpenGuide: () => void }) {
  return (
    <header className="mast">
      <div className="mast-inner">
        <div className="brand">
          <img src="/icon.svg" alt="" />
          Rounds
        </div>
        <span className="mast-divider" />
        <span className="mast-label">Clinical simulation</span>
        <button className="guide-link" onClick={onOpenGuide}>
          <CircleHelp size={17} /> Session guide
        </button>
      </div>
    </header>
  )
}
