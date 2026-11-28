'use client'

import { useEffect, useRef, useState } from 'react'
import { useInterview } from '@/client/use-interview'
import { transcriptRows } from '@/client/captions'
import { AppHeader } from '@/components/app-header'
import { Debrief } from '@/components/debrief'
import { DebugMount } from '@/components/debug/debug-mount'
import { CaseBrief } from '@/components/interview/case-brief'
import { ControlDock } from '@/components/interview/control-dock'
import { PatientStage } from '@/components/interview/patient-stage'
import { StatusBar } from '@/components/interview/status-bar'
import { TranscriptPanel } from '@/components/interview/transcript-panel'
import { SessionGuide } from '@/components/session-guide'
import type { CaseLength } from '@/components/start/cases'
import { StartScreen } from '@/components/start/start-screen'

export function Room({ length }: { length: CaseLength }) {
  const {
    session,
    captions,
    patientCaption,
    phase,
    micCheck,
    manualMic,
    holdMic,
    switchToHoldToSpeak,
    switchToHandsFree,
    activity,
    error,
    muted,
    start,
    send,
    end,
    reset,
    toggleMute,
    busy,
    debug,
    endFailed,
    endRetryable,
  } = useInterview()
  const [now, setNow] = useState(0)
  const guide = useRef<HTMLDialogElement>(null)
  const [cancelling, setCancelling] = useState(false)
  const active = phase === 'active'
  const voice = session?.mode === 'voice'
  const report = phase === 'ended' && session?.report
  const turns = session?.turns ?? []
  const transcript = transcriptRows(turns, captions, patientCaption)
  const name = session?.patient.name ?? null
  const age = session?.patient.age ?? null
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
    if (!cancelling) return
    // A cancel the server refuses for good cannot be retried: drop the session.
    if (phase === 'ended' || (endFailed && !endRetryable)) reset()
    if (phase === 'idle') setCancelling(false)
  }, [cancelling, phase, endFailed, endRetryable, reset])
  // A failed end stays in the ending phase. Mid-cancel that must not open the
  // interview, so it counts as a failed cancel instead.
  const cancelFailed = cancelling && endFailed
  const cancelPending = cancelling && !cancelFailed
  const cancel = () => {
    setCancelling(true)
    void end()
  }
  // The start screen stays up while a connection is made or cancelled.
  const starting = phase === 'idle' || phase === 'connecting' || cancelling
  return (
    <>
      <AppHeader
        onOpenGuide={() => guide.current?.showModal()}
        guideLabel={starting ? 'How a session works' : undefined}
      />
      <main>
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {starting ? (
          <StartScreen
            length={length}
            phase={phase}
            hasSession={!!session}
            micCheck={micCheck}
            onStart={start}
            cancelling={cancelPending}
            cancelFailed={cancelFailed}
            onCancel={cancel}
          />
        ) : report && session ? (
          // The dock (and its draft) unmounts while the debrief shows, so a
          // new interview always starts with an empty draft.
          <Debrief
            id={session.id}
            report={report}
            patient={session.patient}
            sessionTurns={turns}
            reset={reset}
          />
        ) : (
          <>
            <h1 className="sr">Patient interview</h1>
            <div className="workstation">
              <section className="patient-card" aria-label="Patient interview">
                <PatientStage name={name} age={age} emotion={emotion} />
                <ControlDock
                  phase={phase}
                  voice={voice}
                  muted={muted}
                  busy={busy}
                  endFailed={endFailed}
                  endRetryable={endRetryable}
                  onSend={send}
                  onEnd={end}
                  onStartOver={reset}
                  onToggleMute={toggleMute}
                  manualMic={manualMic}
                  onHold={holdMic}
                  onSwitchToHold={switchToHoldToSpeak}
                  onSwitchToHandsFree={() => void switchToHandsFree()}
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
      <DebugMount {...{ debug, session, phase, activity, muted }} />
    </>
  )
}
