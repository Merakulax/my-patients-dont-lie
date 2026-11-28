'use client'

import { useEffect, useRef, useState } from 'react'
import { useInterview } from '@/client/use-interview'
import { useStudent } from '@/client/use-student'
import { transcriptRows } from '@/client/captions'
import { AppHeader } from '@/components/app-header'
import { Debrief } from '@/components/debrief'
import { DebugMount } from '@/components/debug/debug-mount'
import { ControlDock } from '@/components/interview/control-dock'
import { PatientStage } from '@/components/interview/patient-stage'
import { Quiz } from '@/components/quiz/quiz'
import { StatusBar } from '@/components/interview/status-bar'
import { TranscriptPanel } from '@/components/interview/transcript-panel'
import { SessionGuide } from '@/components/session-guide'
import { LESSONS, type CaseChoice } from '@/components/start/cases'
import { StartScreen } from '@/components/start/start-screen'

export function Room({ cases }: { cases: CaseChoice[] }) {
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
    answerQuiz,
    reset,
    toggleMute,
    busy,
    debug,
  } = useInterview()
  const { record } = useStudent()
  // The quiz stays on screen after its last answer until "Finish quiz".
  const [quizShownFor, setQuizShownFor] = useState<string | null>(null)
  const [now, setNow] = useState(0)
  const [scriptedText, setScriptedText] = useState(false)
  // ?lesson=gp-001-full preselects a lesson, for demos and tests.
  const [lessonParam, setLessonParam] = useState<string>()
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    setScriptedText(params.has('text'))
    setLessonParam(params.get('lesson') ?? undefined)
  }, [])
  const guide = useRef<HTMLDialogElement>(null)
  const [cancelling, setCancelling] = useState(false)
  const active = phase === 'active'
  const voice = session?.mode === 'voice'
  const report = phase === 'ended' && session?.report
  const turns = session?.turns ?? []
  // Once per finished session; a reload of the same session is a no-op in the model.
  const sessionId = session?.id
  const length = session?.length ?? 'full'
  const lessonId =
    LESSONS.find((l) => l.caseId === session?.caseId && l.length === length)
      ?.lessonId ?? `${session?.caseId}-${length}`
  useEffect(() => {
    if (report && sessionId) record(report, sessionId, lessonId)
  }, [report, sessionId, lessonId, record])
  const quiz = session?.quiz
  const quizOpen =
    !!quiz && (quiz.status === 'open' || quizShownFor === sessionId)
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
    if (phase === 'ended') reset()
    if (phase === 'idle') setCancelling(false)
  }, [cancelling, phase, reset])
  // A failed end puts the phase back to 'active'. Mid-cancel that must not
  // open the interview, so it counts as a failed cancel instead.
  const cancelFailed = cancelling && phase === 'active'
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
            key={lessonParam}
            cases={cases}
            initialLessonId={lessonParam}
            phase={phase}
            hasSession={!!session}
            micCheck={micCheck}
            onStart={start}
            cancelling={cancelPending}
            cancelFailed={cancelFailed}
            onCancel={cancel}
            scriptedText={scriptedText}
          />
        ) : report && session && quiz && quizOpen ? (
          // The optional quiz sits between End interview and the score (#62).
          <Quiz
            key={session.id}
            quiz={quiz}
            patient={session.patient.name?.split(' ')[0] ?? 'the patient'}
            onAnswer={async (data) => {
              setQuizShownFor(session.id)
              await answerQuiz(data)
            }}
            onDone={() => setQuizShownFor(null)}
          />
        ) : report && session ? (
          // The dock (and its draft) unmounts while the debrief shows, so a
          // new interview always starts with an empty draft.
          <Debrief
            id={session.id}
            report={report}
            patient={session.patient}
            caseId={session.caseId}
            sessionTurns={turns}
            reset={reset}
            quiz={quiz}
          />
        ) : (
          <>
            <h1 className="sr">Patient interview</h1>
            <div className="workstation">
              <section className="patient-card" aria-label="Patient interview">
                <PatientStage
                  caseId={session?.caseId}
                  name={name}
                  age={age}
                  emotion={emotion}
                />
                <ControlDock
                  phase={phase}
                  voice={voice}
                  muted={muted}
                  busy={busy}
                  onSend={send}
                  onEnd={end}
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
                  name={session?.transcriptSpeakerName ?? name}
                  voice={voice}
                  phase={phase}
                  elapsedMs={
                    session ? (session.endedAt ?? now) - session.startedAt : 0
                  }
                />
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
