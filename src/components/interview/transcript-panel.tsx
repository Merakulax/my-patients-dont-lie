'use client'

import { useLayoutEffect, useRef } from 'react'
import { AudioLines, Clock3, MessageSquareText } from 'lucide-react'
import type { transcriptRows } from '@/client/captions'
import { playbackNote } from '@/shared/session'

function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

type Props = {
  rows: ReturnType<typeof transcriptRows>
  name: string | null
  voice: boolean
  phase: string
  elapsedMs: number
}

export function TranscriptPanel({
  rows,
  name,
  voice,
  phase,
  elapsedMs,
}: Props) {
  const feed = useRef<HTMLDivElement>(null)
  const followingLatest = useRef(true)

  useLayoutEffect(() => {
    const log = feed.current
    if (log && followingLatest.current) log.scrollTop = log.scrollHeight
  }, [rows])

  return (
    <section className="transcript">
      <div className="panel-heading">
        <span className="icon-tile">
          <MessageSquareText size={19} />
        </span>
        <h2>Transcript</h2>
        <span className="transcript-state">
          <i />
          {phase === 'active'
            ? 'Live'
            : phase === 'ending'
              ? 'Finishing'
              : 'Standby'}
        </span>
      </div>
      <div
        className="feed"
        role="log"
        aria-label="Interview transcript"
        aria-live="polite"
        tabIndex={0}
        ref={feed}
        onScroll={({ currentTarget: log }) => {
          // scrollTop can be fractional while scrollHeight and clientHeight are rounded.
          followingLatest.current =
            log.scrollHeight - log.clientHeight - log.scrollTop <= 1
        }}
      >
        {rows.length ? (
          rows.map(
            ({ id, turn, label, question, interpretation, provisional }) => {
              const showReply =
                turn?.status === 'delivered' || (!voice && turn?.status === 'pending')
              const reply = provisional || (showReply ? turn.text : '')
              const note = turn && playbackNote(turn.status)
              return (
                <div key={id} className="turn">
                  {label && (
                    <div className="transcript-message student-message">
                      <b>{label}</b>
                      <p>{question}</p>
                      {interpretation && (
                        <details className="heard-reading">
                          <summary>What the patient heard</summary>
                          <p>{interpretation}</p>
                        </details>
                      )}
                    </div>
                  )}
                  {reply && (
                    <div className="transcript-message patient-message">
                      <b>{name ?? 'Patient'}</b>{' '}
                      {provisional && (
                        <small className="speaking-tag">speaking</small>
                      )}
                      <p className={provisional ? 'provisional' : undefined}>
                        {reply}
                      </p>
                    </div>
                  )}
                  {note && <small>{note}</small>}
                </div>
              )
            },
          )
        ) : (
          <div className="empty">
            <span className="empty-icon">
              {voice ? (
                <AudioLines size={28} strokeWidth={1.6} />
              ) : (
                <MessageSquareText size={28} strokeWidth={1.6} />
              )}
            </span>
            <h3>No conversation yet</h3>
            <p>
              Your conversation will appear here
              <br />
              when the interview begins.
            </p>
          </div>
        )}
      </div>
      <div className="panel-foot">
        <Clock3 size={14} />
        <span>Session time</span>
        <b>{duration(elapsedMs)}</b>
      </div>
    </section>
  )
}
