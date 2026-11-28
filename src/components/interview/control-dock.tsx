'use client'

import { useState } from 'react'
import { HoldToSpeak } from './hold-to-speak'
import { AudioLines, Mic, MicOff, Send, Square } from 'lucide-react'

type Props = {
  phase: string
  voice: boolean
  muted: boolean
  busy: boolean
  endFailed: boolean
  endRetryable: boolean
  onSend: (text: string) => void | Promise<void>
  onEnd: () => void | Promise<void>
  onStartOver: () => void
  onToggleMute: () => void
  manualMic: boolean
  onHold: (pressed: boolean) => void
  onSwitchToHold: () => void
  onSwitchToHandsFree: () => void
}

export function ControlDock({
  phase,
  voice,
  muted,
  busy,
  endFailed,
  endRetryable,
  onSend,
  onEnd,
  onStartOver,
  onToggleMute,
  manualMic,
  onHold,
  onSwitchToHold,
  onSwitchToHandsFree,
}: Props) {
  const [draft, setDraft] = useState('')
  const active = phase === 'active'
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
              : 'Finishing the interview'}
          </h3>
          <p>
            {active
              ? voice
                ? muted
                  ? manualMic
                    ? 'Hold Space or the microphone button to speak.'
                    : 'Microphone muted'
                  : manualMic
                    ? 'Microphone open. Release to mute.'
                    : 'Microphone connected'
                : 'Type a question for your patient.'
              : 'Preparing your debrief.'}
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
            {voice && !manualMic && (
              <button className="secondary" onClick={onSwitchToHold}>
                Switch to hold to speak
              </button>
            )}
            {voice && manualMic && (
              <HoldToSpeak muted={muted} onHold={onHold} />
            )}
            {voice && manualMic && (
              <button className="secondary" onClick={onSwitchToHandsFree}>
                Switch to hands-free
              </button>
            )}
            {voice && !manualMic && (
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
      ) : null}
    </div>
  )
}
