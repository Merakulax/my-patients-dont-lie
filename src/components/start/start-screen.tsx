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
  lessonChoices,
  lessonLine,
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

const LAST = [
  '',
  'your first interview',
  'your last two interviews',
  'your last three interviews',
]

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
  const { model, reset } = useStudent()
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
  const [tips, setTips] = useState<'before' | 'later' | null>(null)
  const tipsNow = tips ?? (pick.target === 1 ? 'before' : 'later')
  const others = lessons.filter((l) => l !== recommended)
  const first = model.sessions === 0
  const lead = first
    ? 'Start with a short one. You know nothing about them yet.'
    : `Chosen from how ${LAST[model.sessions] ?? `your last ${model.sessions} interviews`} went. You know nothing about them yet.`
  const reason = first ? 'A first visit to see where you stand.' : pick.reason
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
          <span className="start-label">
            Session {model.sessions + 1} · General practice
          </span>
          <h1>Your next patient is picked for you.</h1>
          <p>{lead}</p>
        </div>
        <fieldset className="start-group start-lessons" disabled={!waiting}>
          <legend className="sr">Lesson</legend>
          <label className="sm-lesson">
            <img src={recommended.portrait} alt="" />
            <span className="sm-lesson-body">
              <span className="sm-lesson-head">
                <span className="chip">Recommended for you</span>
                <span className="choice-row">
                  <input
                    type="radio"
                    name="lesson"
                    checked={isRecommended}
                    onChange={() => setChosen(recommended.lessonId)}
                  />
                  <strong>{recommended.room}</strong>
                </span>
                <span>{lessonLine(recommended, true)}</span>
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
                Or choose another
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
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </fieldset>
        <fieldset className="start-group" disabled={!waiting}>
          <legend>Coach tips</legend>
          <div className="start-choices sm-tips">
            <label className="choice">
              <input
                type="radio"
                name="tips"
                checked={tipsNow === 'before'}
                onChange={() => setTips('before')}
              />
              <span className="choice-text">
                <strong>Two tips before I start</strong>
                <span>What to watch for in this lesson</span>
              </span>
            </label>
            <label className="choice">
              <input
                type="radio"
                name="tips"
                checked={tipsNow === 'later'}
                onChange={() => setTips('later')}
              />
              <span className="choice-text">
                <strong>No tips now</strong>
                <span>Show them in the debrief instead</span>
              </span>
            </label>
          </div>
        </fieldset>
      </div>
      <div className="start-panel">
        <SkillList
          model={model}
          focus={selected.focus}
          onReset={reset}
          disabled={!waiting}
        />
        <hr className="start-rule" />
        <section className="start-sound" aria-labelledby="sound-check">
          <h2 id="sound-check">Sound check</h2>
          <div className="start-mic">
            <div className="start-mic-row">
              <span>Microphone</span>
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
              <Mic size={16} /> Test microphone
            </button>
            <button
              className="outline"
              onClick={playTestTone}
              disabled={!waiting}
            >
              <Play size={16} /> Play test sound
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
        <p className="start-fine">
          The patient is simulated by AI. No audio is stored, only the
          transcript.
        </p>
      </div>
    </div>
  )
}
