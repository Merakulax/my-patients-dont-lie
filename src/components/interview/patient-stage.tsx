'use client'

import type { Emotion } from '@/shared/session'

export function PatientStage({
  name,
  age,
  emotion,
}: {
  name: string
  age: number
  emotion: Emotion
}) {
  return (
    <div className="stage">
      <img
        className="portrait"
        src={'/patient/' + emotion + '.webp'}
        alt={'Simulated patient ' + name}
      />
      <span className="stage-label">
        <span />
        PATIENT VIEW
      </span>
      <div className="identity">
        <div className="stage-overline">AI SIMULATED PATIENT</div>
        <h2>{name}</h2>
        <p>
          {age} years old <span>·</span> Unscheduled appointment
        </p>
      </div>
    </div>
  )
}
