'use client'

import { useState } from 'react'
import { AudioLines, Keyboard, Mic, MicOff, Send, Square } from 'lucide-react'
import type { Mode } from '@/shared/session'

type Props = {
  phase: string
  voice: boolean
  muted: boolean
  busy: boolean
  hasSession: boolean
  endFailed: boolean
  endRetryable: boolean
  onStart: (mode: Mode) => void | Promise<void>
  onSend: (text: string) => void | Promise<void>
  onEnd: () => void | Promise<void>
  onCancel: () => void
  onStartOver: () => void
  onToggleMute: () => void
}

export function ControlDock({
  phase,
  voice,
  muted,
  busy,
  hasSession,
  endFailed,
  endRetryable,
  onStart,
  onSend,
  onEnd,
  onCancel,
  onStartOver,
  onToggleMute,
}: Props) {
  const [draft, setDraft] = useState('')
  const active = phase === 'active'
  const waiting = phase === 'idle'
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy || !active) return
    setDraft('')
    await onSend(text)
  }
  return (
    <div className="dock">
      <div className="dock-intro">
        <span className="audio-tile">
          <AudioLines size={24} />
        </span>
        <div>
          <h3>
            {active
              ? voice
                ? 'Voice interview'
                : 'Text interview'
              : 'Begin the interview'}
          </h3>
          <p>
            {active
              ? voice
                ? muted
                  ? 'Microphone muted'
                  : 'Microphone connected'
                : 'Type a question for your patient.'
              : 'Speak with the patient live, or practice by text with prewritten replies.'}
          </p>
        </div>
      </div>
      {active ? (
        <>
          <form className="composer" onSubmit={submit}>
            <label className="sr" htmlFor="question">
              Your question
            </label>
            <input
              id="question"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type your question…"
              disabled={busy}
            />
            <button
              className="primary"
              disabled={busy || !draft.trim()}
              aria-label="Send question"
            >
              <Send size={17} />
            </button>
          </form>
          <div className="active-actions">
            {voice && (
              <button className="secondary" onClick={onToggleMute}>
                {muted ? <MicOff size={16} /> : <Mic size={16} />}{' '}
                {muted ? 'Unmute' : 'Mute'}
              </button>
            )}
            <button className="secondary" onClick={() => void onEnd()}>
              <Square size={13} /> End interview
            </button>
          </div>
        </>
      ) : phase === 'connecting' && hasSession ? (
        <div className="start-actions">
          <span role="status">Connecting to your patient…</span>
          <button className="secondary" onClick={onCancel}>
            Cancel connection
          </button>
        </div>
      ) : phase === 'ending' && endFailed ? (
        <div className="start-actions">
          <span role="status">
            {endRetryable
              ? 'The interview has not been saved yet.'
              : 'This interview cannot be saved.'}
          </span>
          {endRetryable && (
            <button className="primary" onClick={() => void onEnd()}>
              Try again
            </button>
          )}
          <button className="secondary" onClick={onStartOver}>
            Start over without saving
          </button>
        </div>
      ) : (
        <div className="start-actions">
          <button
            className="primary"
            disabled={!waiting}
            onClick={() => void onStart('voice')}
          >
            <Mic size={17} />
            {phase === 'connecting' ? 'Connecting…' : 'Start voice interview'}
          </button>
          <button
            className="secondary"
            disabled={!waiting}
            onClick={() => void onStart('text')}
          >
            <Keyboard size={17} /> Use text
          </button>
        </div>
      )}
    </div>
  )
}
