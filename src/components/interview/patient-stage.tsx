'use client'

import type { Emotion } from '@/shared/session'

export function PatientStage({
  name,
  age,
  emotion,
}: {
  name: string | null
  age: number | null
  emotion: Emotion
}) {
  return (
    <div className="stage">
      <img
        className="portrait"
        src={'/patient/' + emotion + '.webp'}
        alt={'Simulated patient'}
      />
      <span className="stage-label">
        <span />
        PATIENT VIEW
      </span>
      <div className="identity">
        <div className="stage-overline">AI SIMULATED PATIENT</div>
        <h2>{name ?? 'Patient'}</h2>
        <p>
          {age !== null && (
            <>
              {age} years old <span>·</span>{' '}
            </>
          )}
          Unscheduled appointment
        </p>
      </div>
    </div>
  )
}
