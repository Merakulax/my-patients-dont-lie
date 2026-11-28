'use client'

import { useEffect, useRef, useState } from 'react'
import { Stethoscope } from 'lucide-react'
import { useInterview } from '@/client/use-interview'
import { transcriptRows } from '@/client/captions'
import { AppHeader } from '@/components/app-header'
import { Debrief } from '@/components/debrief'
import { CaseBrief } from '@/components/interview/case-brief'
import { ControlDock } from '@/components/interview/control-dock'
import { PatientStage } from '@/components/interview/patient-stage'
import { StatusBar } from '@/components/interview/status-bar'
import { TranscriptPanel } from '@/components/interview/transcript-panel'
import { SessionGuide } from '@/components/session-guide'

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
  const [now, setNow] = useState(0)
  const guide = useRef<HTMLDialogElement>(null)
  const cancelToRoom = useRef(false)
  const active = phase === 'active'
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
    if (cancelToRoom.current && phase === 'ended') {
      cancelToRoom.current = false
      reset()
    }
    if (phase === 'active' || phase === 'idle') cancelToRoom.current = false
  }, [phase, reset])
  return (
    <>
      <AppHeader onOpenGuide={() => guide.current?.showModal()} />
      <main>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {report && session ? (
          // The dock (and its draft) unmounts while the debrief shows, so a
          // new interview always starts with an empty draft.
          <Debrief
            id={session.id}
            report={report}
            sessionTurns={turns}
            reset={reset}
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
                <PatientStage name={name} age={age} emotion={emotion} />
                <ControlDock
                  phase={phase}
                  voice={voice}
                  muted={muted}
                  busy={busy}
                  hasSession={!!session}
                  onStart={start}
                  onSend={send}
                  onEnd={end}
                  onCancel={() => {
                    cancelToRoom.current = true
                    void end()
                  }}
                  onToggleMute={toggleMute}
                />
              </section>
              <aside className="side">
                <TranscriptPanel
                  rows={transcript}
                  name={name}
                  voice={voice}
                  phase={phase}
                  elapsedMs={
                    session ? (session.endedAt ?? now) - session.startedAt : 0
                  }
                />
                <CaseBrief />
              </aside>
            </div>
            <StatusBar status={status} />
          </>
        )}
      </main>
      <SessionGuide ref={guide} />
    </>
  )
}
