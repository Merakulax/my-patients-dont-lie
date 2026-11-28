'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  AudioLines,
  BookOpen,
  Check,
  CircleHelp,
  Clock3,
  Keyboard,
  MessageSquareText,
  Mic,
  MicOff,
  Radio,
  Send,
  Stethoscope,
  Square,
  X,
} from 'lucide-react'
import { useInterview } from '@/client/use-interview'
import { transcriptRows } from '@/client/captions'
import { Debrief } from '@/components/debrief'
import { playbackNote } from '@/shared/session'

function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

export default function Room() {
  const {
    session,
    captions,
    phase,
    activity,
    error,
    muted,
    start,
    send,
    end,
    reset,
    toggleMute,
    busy,
  } = useInterview()
  const [draft, setDraft] = useState('')
  const [now, setNow] = useState(0)
  const guide = useRef<HTMLDialogElement>(null)
  const feed = useRef<HTMLDivElement>(null)
  const cancelToRoom = useRef(false)
  const active = phase === 'active'
  const waiting = phase === 'idle'
  const voice = session?.mode === 'voice'
  const report = phase === 'ended' && session?.report
  const turns = session?.turns ?? []
  const transcript = transcriptRows(turns, captions)
  const name = session?.patient.name ?? 'Thomas Berger'
  const age = session?.patient.age ?? 56
  const emotion = turns.at(-1)?.emotion ?? 'neutral'
  const status = active
    ? {
        listening: 'Listening',
        thinking: 'Thinking',
        speaking: 'Patient speaking',
        student: 'Your turn',
      }[activity]
    : (
        {
          idle: 'Ready to begin',
          connecting: 'Connecting',
          ending: 'Finishing',
          ended: 'Complete',
        } as Record<string, string>
      )[phase]
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(clock)
  }, [active])
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [captions, transcript.length, turns.at(-1)?.text])
  useEffect(() => {
    if (cancelToRoom.current && phase === 'ended') {
      cancelToRoom.current = false
      reset()
    }
    if (phase === 'active' || phase === 'idle') cancelToRoom.current = false
  }, [phase, reset])
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy || !active) return
    setDraft('')
    await send(text)
  }
  return (
    <>
      <header className="mast">
        <div className="mast-inner">
          <div className="brand">
            <img src="/icon.svg" alt="" />
            Rounds
          </div>
          <span className="mast-divider" />
          <span className="mast-label">Clinical simulation</span>
          <button
            className="guide-link"
            onClick={() => guide.current?.showModal()}
          >
            <CircleHelp size={17} /> Session guide
          </button>
        </div>
      </header>
      <main>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {report && session ? (
          <Debrief
            id={session.id}
            report={report}
            sessionTurns={turns}
            reset={() => {
              setDraft('')
              reset()
            }}
          />
        ) : (
          <>
            <div className="heading">
              <div className="eyebrow location">
                <i /> INTERVIEW WORKSPACE
              </div>
              <div className="heading-row">
                <h1>Consultation room</h1>
                <span className="case-pill">
                  <Stethoscope size={16} /> General practice
                </span>
              </div>
            </div>
            <div className="workstation">
              <section className="patient-card" aria-label="Patient interview">
                <div className="stage">
                  <img
                    className="portrait"
                    src={'/patient/' + emotion + '.webp'}
                    alt={'Simulated patient ' + name}
                  />
                  <span className="stage-label">
                    <span />
                    PATIENT VIEW
                  </span>
                  <div className="identity">
                    <div className="stage-overline">AI SIMULATED PATIENT</div>
                    <h2>{name}</h2>
                    <p>
                      {age} years old <span>·</span> Unscheduled appointment
                    </p>
                  </div>
                </div>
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
                          : 'Speak with Thomas live, or practice by text with prewritten replies.'}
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
                          <button className="secondary" onClick={toggleMute}>
                            {muted ? <MicOff size={16} /> : <Mic size={16} />}{' '}
                            {muted ? 'Unmute' : 'Mute'}
                          </button>
                        )}
                        <button
                          className="secondary"
                          onClick={() => void end()}
                        >
                          <Square size={13} /> End interview
                        </button>
                      </div>
                    </>
                  ) : phase === 'connecting' && session ? (
                    <div className="start-actions">
                      <span role="status">Connecting to your patient…</span>
                      <button
                        className="secondary"
                        onClick={() => {
                          cancelToRoom.current = true
                          void end()
                        }}
                      >
                        Cancel connection
                      </button>
                    </div>
                  ) : (
                    <div className="start-actions">
                      <button
                        className="primary"
                        disabled={!waiting}
                        onClick={() => void start('voice')}
                      >
                        <Mic size={17} />
                        {phase === 'connecting'
                          ? 'Connecting…'
                          : 'Start voice interview'}
                      </button>
                      <button
                        className="secondary"
                        disabled={!waiting}
                        onClick={() => void start('text')}
                      >
                        <Keyboard size={17} /> Use text
                      </button>
                    </div>
                  )}
                </div>
              </section>
              <aside className="side">
                <section className="transcript">
                  <div className="panel-heading">
                    <span className="icon-tile">
                      <MessageSquareText size={19} />
                    </span>
                    <h2>Transcript</h2>
                    <span className="transcript-state">
                      <i />
                      {active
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
                    ref={feed}
                  >
                    {transcript.length ? (
                      transcript.map(({ id, turn: t, label, question, interpretation }) => (
                        <div key={id} className="turn">
                          {label && (
                            <>
                              <b>{label}</b>
                              <p>{question}</p>
                              {interpretation && (
                                <details className="heard-reading">
                                  <summary>What Thomas heard</summary>
                                  <p>{interpretation}</p>
                                </details>
                              )}
                            </>
                          )}
                          {t?.text &&
                            (t.status === 'delivered' ||
                              (!voice && t.status === 'pending')) && (
                              <>
                                <b>{name}</b>
                                <p>{t.text}</p>
                              </>
                            )}
                          {t && playbackNote(t.status) && (
                            <small>{playbackNote(t.status)}</small>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="empty">
                        <span className="empty-icon">
                          <AudioLines size={28} strokeWidth={1.6} />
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
                    <b>
                      {duration(
                        session
                          ? (session.endedAt ?? now) - session.startedAt
                          : 0,
                      )}
                    </b>
                  </div>
                </section>
                <section className="brief">
                  <div className="brief-title">
                    <BookOpen size={18} />
                    <h2>Case brief</h2>
                  </div>
                  <p>
                    An unscheduled appointment in general practice. Take a
                    history and explore what brought the patient in today.
                  </p>
                </section>
              </aside>
            </div>
            <footer>
              <span>
                <Radio size={15} /> {status}
              </span>
              <span>
                <Activity size={14} /> Clinical skills practice
              </span>
            </footer>
          </>
        )}
      </main>
      <dialog
        ref={guide}
        onClick={(e) => {
          if (e.target === guide.current) guide.current.close()
        }}
      >
        <div className="guide-title">
          <BookOpen />
          <h2>Session guide</h2>
          <button
            aria-label="Close guide"
            onClick={() => guide.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <ol>
          <li>
            Start a voice interview and allow microphone access, or choose text.
          </li>
          <li>
            Introduce yourself and ask follow-up questions. In voice mode,
            automatic captions appear after you pause and can mishear words.
          </li>
          <li>
            End the interview to review clinical coverage, feedback and
            transcript evidence.
          </li>
        </ol>
        <button className="primary" onClick={() => guide.current?.close()}>
          <Check size={16} /> Got it
        </button>
      </dialog>
    </>
  )
}
