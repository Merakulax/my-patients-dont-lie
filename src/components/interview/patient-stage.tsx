'use client'

import { PatientFace, type SampleMouth } from './patient-face'
import type { Activity } from '@/client/voice'
import type { Emotion } from '@/shared/session'

export function PatientStage({
  activity,
  caseId,
  name,
  age,
  emotion,
  sampleMouth,
}: {
  activity: Activity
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
        activity={activity}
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
