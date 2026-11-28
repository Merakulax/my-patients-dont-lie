'use client'

import { BookOpen } from 'lucide-react'

export function CaseBrief() {
  return (
    <section className="brief">
      <div className="brief-title">
        <BookOpen size={18} />
        <h2>Case brief</h2>
      </div>
      <p>
        An unscheduled appointment in general practice. Take a history and
        explore what brought the patient in today.
      </p>
    </section>
  )
}
