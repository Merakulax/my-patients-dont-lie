'use client'

import { casePortrait } from '../start/cases'
import type { Emotion } from '@/shared/session'

export function PatientStage({
  caseId,
  name,
  age,
  emotion,
}: {
  caseId?: string
  name: string | null
  age: number | null
  emotion: Emotion
}) {
  return (
    <div className="stage">
      <img
        className="portrait"
        src={casePortrait(caseId, emotion)}
        alt={'Simulated patient'}
      />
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
