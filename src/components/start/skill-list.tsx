'use client'

import { SKILLS, type SkillId, type StudentModel } from '@/student/model'
import { Explain } from '../explain'

const sessionCount = (n: number) => `${n} ${n === 1 ? 'session' : 'sessions'}`

// The student's six skills before a lesson. Rows the selected patient trains
// are tinted. Before the first session there are no numbers to show.
export function SkillList({
  model,
  focus,
}: {
  model: StudentModel
  focus: SkillId[]
}) {
  const measured = model.sessions > 0
  return (
    <section className="start-skills" aria-labelledby="your-skills">
      <div className="sm-panel-head">
        <h2 id="your-skills">Your skills</h2>
        <span>
          {measured ? sessionCount(model.sessions) : 'Not measured yet'}
        </span>
      </div>
      <p className="sm-legend-line">
        <i className="sm-dot" aria-hidden="true" /> Trained by this patient
      </p>
      <ul className="sm-skills">
        {SKILLS.map((skill) => {
          const level = Math.round(model.levels[skill.id])
          const trained = focus.includes(skill.id)
          return (
            <li
              className={'sm-skill-item' + (trained ? ' is-focus' : '')}
              key={skill.id}
            >
              <Explain label={skill.name} text={skill.explanation}>
                <span className="sm-skill-head">
                  <span className="sm-skill-name">
                    {trained && <i className="sm-dot" aria-hidden="true" />}
                    {skill.name}
                    {trained && (
                      <span className="sr">, trained by this patient</span>
                    )}
                  </span>
                  <span className="sm-skill-level">
                    {measured ? level : '–'}
                  </span>
                </span>
              </Explain>
              <span
                className="sm-bar"
                role="meter"
                aria-label={skill.name}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={measured ? level : 0}
                aria-valuetext={measured ? String(level) : 'Not measured yet'}
              >
                {measured && <i style={{ width: `${level}%` }} />}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
