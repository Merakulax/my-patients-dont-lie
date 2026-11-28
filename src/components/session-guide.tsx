'use client'

import type { Ref } from 'react'
import { BookOpen, Check, X } from 'lucide-react'

export function SessionGuide({ ref }: { ref: Ref<HTMLDialogElement> }) {
  const close = (dialog: HTMLDialogElement | null) => dialog?.close()
  return (
    <dialog
      ref={ref}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(e.currentTarget)
      }}
    >
      <div className="guide-title">
        <BookOpen />
        <h2>Session guide</h2>
        <button
          aria-label="Close guide"
          onClick={(e) => close(e.currentTarget.closest('dialog'))}
        >
          <X size={20} />
        </button>
      </div>
      <ol>
        <li>
          Start the interview and allow microphone access. You can also type your questions.
        </li>
        <li>
          Introduce yourself and ask follow-up questions. In voice mode,
          automatic captions appear after you pause and can mishear words.
        </li>
        <li>
          End the interview to review clinical coverage, feedback and transcript
          evidence.
        </li>
      </ol>
      <button
        className="primary"
        onClick={(e) => close(e.currentTarget.closest('dialog'))}
      >
        <Check size={16} /> Got it
      </button>
    </dialog>
  )
}
