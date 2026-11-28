'use client'

import { Keyboard, Mic, Play } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { MicCheck } from '@/client/crowded-room'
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
  const begin = (mode: Mode) => {
    mic.stop()
    void onStart(mode, micMode, selected.caseId, selected.length)
  }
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
                Your goal: find at least {findingGoal(recommended)} findings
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
                            Goal: at least {findingGoal(l)} findings. Trains{' '}
                            {names(l.focus)}.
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
            <button
              className="start-primary"
              disabled={!waiting}
              onClick={() => begin('voice')}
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
                onClick={() => begin('text')}
              >
                <Keyboard size={16} /> Use text
              </button>
            )}
          </div>
        )}
        <hr className="start-rule" />
        <section
          className="start-sound start-strip"
          aria-labelledby="sound-check"
        >
          <div className="start-mic">
            <div className="start-mic-row">
              <h2 id="sound-check">Sound check</h2>
              <span className={'mic-state mic-' + mic.state}>{stateText}</span>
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
              {mic.state === 'denied' && 'No microphone. You can type instead.'}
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
              <option value="hold">Hold Space to speak</option>
              <option value="hands-free">Hands-free</option>
              <option value="crowded">Hands-free with room check</option>
            </select>
          </label>
        </section>
        <p className="start-fine">
          The patient is simulated by AI. No audio is stored, only the
          transcript.
        </p>
      </div>
    </div>
  )
}
