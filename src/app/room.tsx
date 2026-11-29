'use client'

import { useEffect, useRef, useState } from 'react'
import { useInterview } from '@/client/use-interview'
import { useExamMode } from '@/client/use-exam-mode'
import { useStudent } from '@/client/use-student'
import { transcriptRows } from '@/client/captions'
import { AppHeader } from '@/components/app-header'
import { Debrief } from '@/components/debrief'
import { Reveal } from '@/components/debrief/reveal'
import { DebugMount } from '@/components/debug/debug-mount'
import { CoachHint } from '@/components/interview/coach-hint'
import { ControlDock } from '@/components/interview/control-dock'
import { PatientStage } from '@/components/interview/patient-stage'
import { Quiz } from '@/components/quiz/quiz'
import { StatusBar } from '@/components/interview/status-bar'
import { TranscriptPanel } from '@/components/interview/transcript-panel'
import { SessionGuide } from '@/components/session-guide'
import {
  casePortrait,
  difficultyName,
  lessonChoices,
  type CaseChoice,
} from '@/components/start/cases'
import { recommend } from '@/student/recommend'
import { SKILLS, type SkillId } from '@/student/model'
import { StartScreen } from '@/components/start/start-screen'

const NO_FOCUS: SkillId[] = []

export function Room({ cases }: { cases: CaseChoice[] }) {
  const {
    session,
    captions,
    patientCaption,
    sampleMouth,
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
  const { model, record } = useStudent()
  const { exam } = useExamMode()
  // The reveal plays only for a session that ends while this page is open,
  // so a reload or a return to a finished session lands on the debrief.
  const [revealId, setRevealId] = useState<string | null>(null)
  const [nextLessonId, setNextLessonId] = useState<string | undefined>()
  // Decided during render, so the debrief never flashes before the reveal.
  const [seenPhase, setSeenPhase] = useState(phase)
  if (phase !== seenPhase) {
    setSeenPhase(phase)
    if (
      phase === 'ended' &&
      (seenPhase === 'active' || seenPhase === 'ending') &&
      session?.id
    )
      setRevealId(session.id)
  }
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
  const lessons = lessonChoices(cases)
  // Cases outside the lesson list get a default focus from lessonChoices.
  const lesson = lessons.find(
    (l) => l.caseId === session?.caseId && l.length === length,
  )
  const lessonId = lesson?.lessonId ?? `${session?.caseId}-${length}`
  useEffect(() => {
    if (report && sessionId)
      record(report, sessionId, lessonId, lesson?.focus ?? [])
  }, [report, sessionId, lessonId, lesson, record])
  const quiz = session?.quiz
  const quizOpen =
    !!quiz && (quiz.status === 'open' || quizShownFor === sessionId)
  const change = model.history.find((h) => h.sessionId === sessionId)
  // Same choices as the start screen, so the debrief names the lesson it opens.
  const pick = recommend(model, lessons)
  const nextCase = cases.find((c) => c.caseId === pick.lesson.caseId)
  const minutes =
    pick.lesson.length === 'full' && nextCase
      ? ` · ${nextCase.length.minutes} minutes`
      : ''
  const weakest = Math.min(...Object.values(model.levels))
  const next = {
    portrait: casePortrait(pick.lesson.caseId, 'neutral'),
    title: `${pick.lesson.room} · ${difficultyName(pick.lesson.challenge)}${minutes}`,
    skill: SKILLS.find((s) => s.id === pick.focus[0])!.name,
    weakest: model.levels[pick.focus[0]] === weakest,
  }
  const meetNext = () => {
    setNextLessonId(pick.lesson.lessonId)
    setRevealId(null)
    setQuizShownFor(null)
    reset()
  }
  const transcript = transcriptRows(turns, captions, patientCaption)
  const name = session?.patient.name ?? null
  const age = session?.patient.age ?? null
  const emotion = turns.at(-1)?.emotion ?? 'neutral'
  const status = active
    ? {
        listening: voice ? 'Listening' : 'Ready for your question',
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
            key={nextLessonId ?? lessonParam}
            cases={cases}
            initialLessonId={nextLessonId ?? lessonParam}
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
              // Keeps the quiz on screen once its last answer closes it.
              if (!('skip' in data)) setQuizShownFor(session.id)
              try {
                await answerQuiz(data)
              } catch (e) {
                setQuizShownFor(null)
                throw e
              }
            }}
            // The reveal follows the quiz, also when the page was reloaded
            // half way through it.
            onDone={() => {
              setQuizShownFor(null)
              setRevealId(session.id)
            }}
          />
        ) : report && session && revealId === session.id ? (
          // The reveal follows the quiz, or comes straight after End when it was skipped.
          <Reveal
            report={report}
            patient={{
              name: session.patient.name ?? 'Your patient',
              age: session.patient.age ?? null,
            }}
            change={change}
            levels={model.levels}
            next={next}
            onNext={meetNext}
            onDone={() => setRevealId(null)}
            bonus={quiz?.result?.bonus}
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
            change={change}
            levels={model.levels}
            next={next}
            onNext={meetNext}
          />
        ) : (
          <>
            <h1 className="sr">Patient interview</h1>
            <div className="workstation">
              <section className="patient-card" aria-label="Patient interview">
                <PatientStage
                  activity={activity}
                  caseId={session?.caseId}
                  name={name}
                  age={age}
                  emotion={emotion}
                  sampleMouth={
                    active && voice && activity === 'speaking'
                      ? sampleMouth
                      : undefined
                  }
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
                  hint={
                    <CoachHint
                      session={session}
                      focus={lesson?.focus ?? NO_FOCUS}
                      model={model}
                      exam={exam}
                    />
                  }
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
              </aside>
            </div>
            <StatusBar status={status} voice={voice} />
          </>
        )}
      </main>
      <SessionGuide ref={guide} />
      <DebugMount {...{ debug, session, phase, activity, muted }} />
    </>
  )
}
