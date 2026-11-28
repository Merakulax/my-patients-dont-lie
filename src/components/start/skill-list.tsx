'use client'

import { useState } from 'react'
import { SKILLS, type SkillId, type StudentModel } from '@/student/model'
import { Explain } from '../explain'

const sessionCount = (n: number) =>
  n === 0 ? 'No sessions yet' : `${n} ${n === 1 ? 'session' : 'sessions'}`

// The student's six skills before a lesson, with the lesson's focus marked.
export function SkillList({
  model,
  focus,
  onReset,
  disabled = false,
}: {
  model: StudentModel
  focus: SkillId[]
  onReset: () => void
  disabled?: boolean
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <section className="start-skills" aria-labelledby="your-skills">
      <div className="sm-panel-head">
        <h2 id="your-skills">Your skills</h2>
        <span>{sessionCount(model.sessions)}</span>
      </div>
      <ul className="sm-skills">
        {SKILLS.map((skill) => {
          const level = Math.round(model.levels[skill.id])
          return (
            <li className="sm-skill" key={skill.id}>
              <span className="sm-skill-name">
                {skill.name}
                <Explain label={skill.name} text={skill.explanation} />
                {focus.includes(skill.id) && (
                  <span className="sm-focus">Focus</span>
                )}
              </span>
              <span className="sm-skill-level">{level}</span>
              <span
                className="sm-bar"
                role="meter"
                aria-label={skill.name}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={level}
              >
                <i style={{ width: `${level}%` }} />
              </span>
            </li>
          )
        })}
      </ul>
      {confirming ? (
        <div className="sm-confirm" role="group" aria-label="Reset progress">
          <span>Reset all six skills to the start?</span>
          <div>
            <button
              className="outline"
              onClick={() => {
                onReset()
                setConfirming(false)
              }}
            >
              Reset
            </button>
            <button className="outline" onClick={() => setConfirming(false)}>
              Keep my progress
            </button>
          </div>
        </div>
      ) : (
        <button
          className="sm-reset"
          disabled={disabled}
          onClick={() => setConfirming(true)}
        >
          Reset my progress
        </button>
      )}
    </section>
  )
}
