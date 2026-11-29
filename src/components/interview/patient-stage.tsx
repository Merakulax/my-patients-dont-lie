'use client'

import { PatientFace, type SampleMouth } from './patient-face'
import type { Emotion } from '@/shared/session'

export function PatientStage({
  caseId,
  name,
  age,
  emotion,
  sampleMouth,
}: {
  caseId?: string
  name: string | null
  age: number | null
  emotion: Emotion
  sampleMouth?: SampleMouth
}) {
  return (
    <div className="stage">
      <PatientFace
        key={caseId}
        caseId={caseId}
        emotion={emotion}
        sampleMouth={sampleMouth}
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
