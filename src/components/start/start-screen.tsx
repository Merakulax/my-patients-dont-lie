'use client'

import { Keyboard, Mic, Play } from 'lucide-react'
import { useState } from 'react'
import type { MicCheck } from '@/client/crowded-room'
import type { MicMode } from '@/client/voice'
import type { Mode } from '@/shared/session'
import { lengthLine, LESSONS, type CaseChoice } from './cases'
import { playTestTone, useMicLevel } from './use-mic-level'

type Props = {
  cases: CaseChoice[]
  phase: string
  hasSession: boolean
  onStart: (mode: Mode, micMode: MicMode, caseId: string) => void | Promise<void>
  micCheck?: MicCheck
  cancelling?: boolean
  cancelFailed?: boolean
  onCancel: () => void
  // Scripted practice without the LLM. Only reachable with ?text, for tests.
  scriptedText?: boolean
  // A LESSONS lessonId to preselect, e.g. from "Meet your next patient".
  initialLessonId?: string
}

export function StartScreen({
  cases,
  phase,
  hasSession,
  onStart,
  micCheck,
  cancelling = false,
  cancelFailed = false,
  onCancel,
  scriptedText = false,
  initialLessonId,
}: Props) {
  const preferred = LESSONS.find((l) => l.lessonId === initialLessonId)?.caseId
  const [chosen, setChosen] = useState(
    cases.find((c) => c.caseId === preferred)?.caseId ?? cases[0].caseId,
  )
  const selected = cases.find((c) => c.caseId === chosen) ?? cases[0]
  const mic = useMicLevel()
  const [micMode, setMicMode] = useState<MicMode>('hold')
  const waiting = phase === 'idle'
  const connecting = phase !== 'idle' && hasSession
  const begin = (mode: Mode) => {
    mic.stop()
    void onStart(mode, micMode, selected.caseId)
  }
  const stateText =
    mic.state === 'testing'
      ? 'Hearing you'
      : mic.state === 'denied'
        ? 'No microphone'
        : 'Not checked yet'
  return (
    <div className="start">
      <div className="start-main">
        <div className="start-lead">
          <span className="start-label">
            General practice · Unscheduled appointment
          </span>
          <h1>Your next patient is in the room.</h1>
          <p>
            Choose a patient and take their history by voice, or type if you
            prefer. Afterwards the debrief shows what you found and what you
            missed.
          </p>
        </div>
        <fieldset className="start-group">
          <legend>Length</legend>
          <div className="start-choices start-lengths">
            <label className="choice">
              <input type="radio" name="length" defaultChecked />
              <span className="choice-text">
                <strong>Full case</strong>
                <span>{lengthLine(selected.length)}</span>
              </span>
            </label>
          </div>
        </fieldset>
        <fieldset className="start-group" disabled={!waiting}>
          <legend>Who is waiting</legend>
          <div className="start-choices start-patients">
            {cases.map((c) => (
              <label className="choice choice-patient" key={c.caseId}>
                <img src={c.portraitDir + '/neutral.webp'} alt="" />
                <span className="choice-row">
                  <input
                    type="radio"
                    name="patient"
                    checked={chosen === c.caseId}
                    onChange={() => setChosen(c.caseId)}
                  />
                  <span className="choice-text">
                    <strong>{c.manner}</strong>
                    <span>{c.note}</span>
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="start-panel">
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
