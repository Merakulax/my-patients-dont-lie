'use client'

import { useState } from 'react'
import { AudioLines, Mic, MicOff, Send, Square } from 'lucide-react'

type Props = {
  phase: string
  voice: boolean
  muted: boolean
  busy: boolean
  onSend: (text: string) => void | Promise<void>
  onEnd: () => void | Promise<void>
  onToggleMute: () => void
  crowdedCall: boolean
  manualMic: boolean
  onHold: (pressed: boolean) => void
  onSwitchToHold: () => void
}

export function ControlDock({
  phase,
  voice,
  muted,
  busy,
  onSend,
  onEnd,
  onToggleMute,
  crowdedCall,
  manualMic,
  onHold,
  onSwitchToHold,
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
                    ? 'Hold the microphone button while you speak.'
                    : 'Microphone muted'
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
            {voice && crowdedCall && !manualMic && (
              <button className="secondary" onClick={onSwitchToHold}>
                Switch to hold to speak
              </button>
            )}
            {voice && manualMic && (
              <button
                className="secondary hold-mic"
                aria-pressed={!muted}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  onHold(true)
                }}
                onPointerUp={() => onHold(false)}
                onPointerCancel={() => onHold(false)}
                onLostPointerCapture={() => onHold(false)}
                onBlur={() => onHold(false)}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key !== ' ' && e.key !== 'Enter') return
                  e.preventDefault()
                  if (!e.repeat) onHold(true)
                }}
                onKeyUp={(e) => {
                  if (e.key !== ' ' && e.key !== 'Enter') return
                  e.preventDefault()
                  onHold(false)
                }}
              >
                <Mic size={16} /> Hold to speak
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
