'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { Activity, MouthPose } from '@/client/voice'
import type { Emotion } from '@/shared/session'
import { casePortraitDir } from '../start/cases'
import { ExpressionFilter } from './expression-filter'
import { animateFace } from './facial-performance'
import styles from './patient-face.module.css'

export type SampleMouth = () => MouthPose | null

export function PatientFace({
  activity,
  caseId,
  emotion,
  sampleMouth,
}: {
  activity: Activity
  caseId?: string
  emotion: Emotion
  sampleMouth?: SampleMouth
}) {
  const face = useRef<SVGSVGElement>(null)
  const filter = useId()
  const [ready, setReady] = useState(false)
  const posture = useRef<SVGFEColorMatrixElement>(null)
  const features = useRef<SVGFEColorMatrixElement>(null)
  const cue = useRef({ activity, emotion, sampleMouth })
  useLayoutEffect(() => {
    cue.current = { activity, emotion, sampleMouth }
  }, [activity, emotion, sampleMouth])
  const needsAnimation = ready || Boolean(sampleMouth)
  useEffect(() => {
    if (!needsAnimation) return
    return animateFace(
      face.current!,
      posture.current!,
      features.current!,
      ready,
      () => cue.current,
    )
  }, [ready, needsAnimation])
  const folder = casePortraitDir(caseId)
  const texture = ready ? 'neutral' : emotion
  const atlas =
    folder + '/motion/' + (ready ? 'performance' : texture) + '.webp'
  const width = 176 * (ready ? 21 : 6)
  const height = 112 * (ready ? 6 : 3)
  return (
    <svg
      ref={face}
      className={styles.face}
      viewBox="0 0 768 512"
      preserveAspectRatio="xMidYMin slice"
      role="img"
      aria-label={
        'Simulated patient looking ' +
        (emotion === 'neutral' ? 'attentive' : emotion)
      }
      data-expression={emotion}
    >
      <defs>
        <ExpressionFilter
          id={filter}
          folder={folder}
          emotion={emotion}
          posture={posture}
          features={features}
          onReady={setReady}
        />
      </defs>
      <g aria-hidden="true" filter={ready ? 'url(#' + filter + ')' : undefined}>
        <image
          href={folder + '/' + texture + '.webp'}
          width="768"
          height="512"
        />
        <svg
          x="308"
          y="215"
          width="176"
          height="112"
          viewBox="0 0 176 112"
          overflow="hidden"
        >
          <image
            href={atlas}
            className={styles.mouth}
            width={width}
            height={height}
          />
        </svg>
        <svg
          x="296"
          y="104"
          width="176"
          height="112"
          viewBox={ready ? '0 560 176 112' : '0 224 176 112'}
          overflow="hidden"
        >
          <image
            href={atlas}
            className={ready ? styles.eyes : undefined}
            width={width}
            height={height}
          />
        </svg>
      </g>
    </svg>
  )
}
