'use client'

import { useState } from 'react'
import { HoldToSpeak } from './hold-to-speak'
import { AudioLines, Keyboard, Mic, MicOff, Send, Square } from 'lucide-react'

type Props = {
  phase: string
  voice: boolean
  muted: boolean
  busy: boolean
  onSend: (text: string) => void | Promise<void>
  onEnd: () => void | Promise<void>
  onToggleMute: () => void
  manualMic: boolean
  onHold: (pressed: boolean) => void
  onSwitchToHold: () => void
  onSwitchToHandsFree: () => void
  // The coach hint line, shown above the composer.
  hint?: React.ReactNode
}

export function ControlDock({
  phase,
  voice,
  muted,
  busy,
  onSend,
  onEnd,
  onToggleMute,
  manualMic,
  onHold,
  onSwitchToHold,
  onSwitchToHandsFree,
  hint,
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
          {voice ? <AudioLines size={24} /> : <Keyboard size={24} />}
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
          {hint}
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
      ) : null}
    </div>
  )
}
