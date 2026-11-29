'use client'

import { ChevronDown, Keyboard, Mic, Play } from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import type { MicCheck } from '@/client/crowded-room'
import { useExamMode } from '@/client/use-exam-mode'
import { useStudent } from '@/client/use-student'
import type { MicMode } from '@/client/voice'
import type { Length, Mode } from '@/shared/session'
import { SKILLS } from '@/student/model'
import { recommend } from '@/student/recommend'
import {
  findingGoal,
  lessonChoices,
  lessonLine,
  otherLessons,
  type CaseChoice,
  type LessonChoice,
} from './cases'
import { SkillList } from './skill-list'
import { playTestTone, useMicLevel } from './use-mic-level'

type Props = {
  cases: CaseChoice[]
  phase: string
  hasSession: boolean
  onStart: (
    mode: Mode,
    micMode: MicMode,
    caseId: string,
    length: Length,
  ) => void | Promise<void>
  // Preselects a lesson, for example the next lesson offered on the debrief.
  initialLessonId?: string
  micCheck?: MicCheck
  cancelling?: boolean
  cancelFailed?: boolean
  onCancel: () => void
  // Scripted practice without the LLM. Only reachable with ?text, for tests.
  scriptedText?: boolean
}

const NAMES = SKILLS.map((s) => s.name)

const MIC_MODES: { value: MicMode; label: string }[] = [
  { value: 'hold', label: 'Hold Space to speak' },
  { value: 'hands-free', label: 'Hands-free' },
  { value: 'crowded', label: 'Hands-free with room check' },
]

// 'denied' when the browser has blocked the microphone for this site, null
// when it cannot tell (no Permissions API, or no 'microphone' entry).
async function micPermission(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions.query({
      name: 'microphone' as PermissionName,
    })
    return status.state
  } catch {
    return null
  }
}

// Skill names in the reason are set in bold.
function Emphasised({ text }: { text: string }) {
  const parts = text.split(
    new RegExp(
      `(${NAMES.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
    ),
  )
  return (
    <>
      {parts.map((part, i) =>
        NAMES.includes(part) ? (
          <b key={i}>{part}</b>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  )
}

export function StartScreen({
  cases,
  phase,
  hasSession,
  onStart,
  initialLessonId,
  micCheck,
  cancelling = false,
  cancelFailed = false,
  onCancel,
  scriptedText = false,
}: Props) {
  const { model } = useStudent()
  const { exam, setExam } = useExamMode()
  const lessons = lessonChoices(cases)
  const pick = recommend(model, lessons)
  const recommended = pick.lesson
  // Until the student picks, the selection follows the recommendation, which
  // can change once the stored model is read after hydration.
  const [chosen, setChosen] = useState<string | null>(
    lessons.some((l) => l.lessonId === initialLessonId)
      ? initialLessonId!
      : null,
  )
  const selected: LessonChoice =
    lessons.find((l) => l.lessonId === chosen) ?? recommended
  // A preselected lesson (from the URL or the debrief) is always offered,
  // in place of the other length of the same patient.
  let others = otherLessons(lessons, recommended, pick.target)
  if (selected !== recommended && !others.includes(selected))
    others = others.some((l) => l.caseId === selected.caseId)
      ? others.map((l) => (l.caseId === selected.caseId ? selected : l))
      : [...others, selected]
  const first = model.sessions === 0
  const lead = first
    ? 'No chart, no spoilers — take a focused history.'
    : 'Picked from how your last interviews went. No chart, no spoilers.'
  const reason = first ? 'A first visit to see where you stand.' : pick.reason
  const names = (ids: LessonChoice['focus']) =>
    ids.map((id) => SKILLS.find((s) => s.id === id)?.name).join(' and ')
  const mic = useMicLevel()
  const [micMode, setMicMode] = useState<MicMode>('hold')
  const waiting = phase === 'idle'
  const connecting = phase !== 'idle' && hasSession
  // The sound check is optional: collapsed to one row unless the student
  // opens it, or a start fails because the microphone is blocked.
  const [soundOpen, setSoundOpen] = useState(false)
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    if (mic.state === 'testing') setBlocked(false)
  }, [mic.state])
  const showBlocked = () => {
    setBlocked(true)
    setSoundOpen(true)
  }
  const begin = async (mode: Mode) => {
    mic.stop()
    if (mode === 'voice') {
      // A blocked microphone fails every voice start, so say how to fix it
      // instead of creating a session that is torn down at once.
      if ((await micPermission()) === 'denied') return showBlocked()
      setBlocked(false)
    }
    await onStart(mode, micMode, selected.caseId, selected.length)
    // The student may have answered the browser's prompt with "Block".
    if (mode === 'voice' && (await micPermission()) === 'denied') showBlocked()
  }
  const toggleSound = () => {
    if (soundOpen) mic.stop()
    setSoundOpen(!soundOpen)
  }
  // Bring the opened controls into view; they start just below the fold.
  useEffect(() => {
    if (soundOpen)
      document
        .getElementById('sound-check-body')
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [soundOpen])
  const micModeLabel = MIC_MODES.find((m) => m.value === micMode)!.label
  const stateText =
    mic.state === 'testing'
      ? 'Hearing you'
      : mic.state === 'denied'
        ? 'No microphone'
        : 'Not checked yet'
  const isRecommended = selected === recommended
  return (
    <div className="start">
      <div className="start-main">
        <div className="start-lead">
          <span className="start-label">General practice</span>
          <h1>Ready for your next patient?</h1>
          <p>{lead}</p>
        </div>
        <fieldset className="start-group start-lessons" disabled={!waiting}>
          <legend className="sr">Patient</legend>
          <label className="sm-lesson">
            <img src={recommended.portrait} alt="" />
            <span className="sm-lesson-body">
              <span className="sm-lesson-head">
                <span className="chip">Recommended</span>
                <span className="choice-row">
                  <input
                    type="radio"
                    name="lesson"
                    checked={isRecommended}
                    onChange={() => setChosen(recommended.lessonId)}
                  />
                  <strong>{recommended.room}</strong>
                </span>
                <span>{lessonLine(recommended)}</span>
              </span>
              <span className="sm-goal">
                Your goal: find at least {findingGoal(recommended)} of{' '}
                {recommended.target} target findings
              </span>
              <span className="sm-why">
                <span className="eyebrow">Why this patient</span>
                <span className="sm-why-text">
                  <Emphasised text={reason} />
                </span>
              </span>
            </span>
          </label>
          {others.length > 0 && (
            <div
              className="sm-others-group"
              role="group"
              aria-labelledby="other-lessons"
            >
              <h2 id="other-lessons" className="start-legend">
                Or pick another room
              </h2>
              <div className="start-choices sm-others">
                {others.map((l) => (
                  <label className="choice choice-patient" key={l.lessonId}>
                    <img src={l.portrait} alt="" />
                    <span className="choice-row">
                      <input
                        type="radio"
                        name="lesson"
                        checked={selected === l}
                        onChange={() => setChosen(l.lessonId)}
                      />
                      <span className="choice-text">
                        <strong>{l.room}</strong>
                        <span>{lessonLine(l)}</span>
                        {selected === l && (
                          <span className="sm-goal-small">
                            Goal: at least {findingGoal(l)} of {l.target} target
                            findings. Trains {names(l.focus)}.
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </fieldset>
      </div>
      <div className="start-panel">
        <SkillList model={model} focus={selected.focus} />
        <hr className="start-rule" />
        {connecting ? (
          <div className="start-connecting">
            <span role="status">
              {cancelling
                ? 'Cancelling…'
                : cancelFailed
                  ? 'Could not cancel.'
                  : micCheck === 'room'
                    ? 'Stay quiet for two seconds while we measure the room.'
                    : micCheck === 'voice'
                      ? 'At your usual volume, say “Hello, can you hear me clearly?”'
                      : 'Connecting to your patient…'}
            </span>
            <button
              className="outline"
              disabled={cancelling}
              onClick={onCancel}
            >
              {cancelFailed ? 'Try again' : 'Cancel connection'}
            </button>
          </div>
        ) : (
          <div className="start-go">
            {blocked && (
              <p className="mic-blocked" role="alert">
                Your browser is blocking the microphone. Allow it for this site,
                then start again.
              </p>
            )}
            <button
              className="start-primary"
              disabled={!waiting}
              onClick={() => void begin('voice')}
            >
              {phase === 'connecting' ? (
                'Connecting…'
              ) : (
                <>
                  <Mic size={18} /> Start interview
                </>
              )}
            </button>
            {scriptedText && (
              <button
                className="outline"
                disabled={!waiting}
                onClick={() => void begin('text')}
              >
                <Keyboard size={16} /> Use text
              </button>
            )}
          </div>
        )}
        <section className="start-sound" aria-label="Sound check">
          <button
            type="button"
            className="sound-toggle"
            aria-expanded={soundOpen}
            aria-controls="sound-check-body"
            onClick={toggleSound}
          >
            <span>
              Sound check <span aria-hidden="true">·</span>{' '}
              <span className="sound-mode">{micModeLabel}</span>
            </span>
            <ChevronDown className="chevron" size={16} aria-hidden="true" />
          </button>
          <div id="sound-check-body" className="sound-body" hidden={!soundOpen}>
            <div className="start-mic">
              <div className="start-mic-row">
                <span>Microphone</span>
                <span className={'mic-state mic-' + mic.state}>
                  {stateText}
                </span>
              </div>
              <div
                className="meter"
                role="meter"
                aria-label="Microphone level"
                aria-valuemin={0}
                aria-valuemax={1}
                aria-valuenow={Number(mic.level.toFixed(3))}
              >
                <div style={{ width: `${Math.round(mic.level * 100)}%` }} />
              </div>
              <p className="mic-note" role="status">
                {mic.state === 'denied' &&
                  'No microphone. You can type instead.'}
              </p>
            </div>
            <div className="start-tests">
              <button
                className="outline"
                aria-pressed={mic.state === 'testing'}
                onClick={mic.toggle}
                disabled={!waiting}
              >
                <Mic size={15} /> Test microphone
              </button>
              <button
                className="outline"
                onClick={playTestTone}
                disabled={!waiting}
              >
                <Play size={15} /> Play test sound
              </button>
            </div>
            <label className="mic-mode">
              Voice control
              <select
                value={micMode}
                disabled={!waiting}
                onChange={(event) => setMicMode(event.target.value as MicMode)}
              >
                {MIC_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
        <label className="exam-toggle">
          <span className="exam-text">
            <span className="exam-name">Coach hints</span>
            <span className="exam-state" id="coach-hints-state">
              {exam
                ? 'Off, like an exam'
                : 'One quiet tip during the interview'}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            aria-label="Coach hints"
            aria-describedby="coach-hints-state"
            checked={!exam}
            disabled={!waiting}
            onChange={(e) => setExam(!e.target.checked)}
          />
        </label>
        <p className="start-fine">
          The patient is simulated by AI. No audio is stored, only the
          transcript.
        </p>
      </div>
    </div>
  )
}
