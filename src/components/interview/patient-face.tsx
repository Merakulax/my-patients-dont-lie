'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { MouthPose } from '@/client/voice'
import type { Emotion } from '@/shared/session'
import { casePortraitDir } from '../start/cases'
import { ExpressionFilter } from './expression-filter'
import styles from './patient-face.module.css'

export type SampleMouth = () => MouthPose | null

export function PatientFace({
  caseId,
  emotion,
  sampleMouth,
}: {
  caseId?: string
  emotion: Emotion
  sampleMouth?: SampleMouth
}) {
  const face = useRef<SVGSVGElement>(null)
  const filter = useId()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!sampleMouth || !face.current) return
    const sample = sampleMouth
    const style = face.current.style
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    let openness = 0
    let lastTime = 0
    let rounded = 0
    function tick(now: number) {
      const dt = Math.min(now - lastTime, 80)
      lastTime = now
      const pose = sample()
      const target = pose?.openness ?? 0
      // The jaw opens quickly and releases between syllables. Smoothing is in
      // milliseconds so the same audio has the same motion at 60 and 120 Hz.
      openness +=
        (target - openness) *
        (1 - Math.exp(-dt / (target > openness ? 24 : 42)))
      rounded +=
        (Number(pose?.rounded ?? false) - rounded) * (1 - Math.exp(-dt / 45))
      style.setProperty('--mouth-x', -176 * Math.round(openness * 5) + 'px')
      style.setProperty('--mouth-y', rounded > 0.55 ? '-112px' : '0px')
      frame = requestAnimationFrame(tick)
    }
    function stop() {
      cancelAnimationFrame(frame)
      openness = rounded = 0
      style.removeProperty('--mouth-x')
      style.removeProperty('--mouth-y')
    }
    function sync() {
      stop()
      if (!reduced.matches && !document.hidden)
        frame = requestAnimationFrame(tick)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener('change', sync)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', sync)
      reduced.removeEventListener('change', sync)
    }
  }, [sampleMouth])

  // The camera and pose atlases share the original 768 x 512 photo coordinates.
  // Atlas rows are open speech, rounded speech, and blinking, each in six steps.
  const folder = casePortraitDir(caseId)
  const texture = ready ? 'neutral' : emotion
  const atlas = folder + '/motion/' + texture + '.webp'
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
            width="1056"
            height="336"
          />
        </svg>
        <svg
          x="296"
          y="104"
          width="176"
          height="112"
          viewBox="0 224 176 112"
          overflow="hidden"
        >
          <image
            href={atlas}
            className={ready ? styles.eyes : undefined}
            width="1056"
            height="336"
          />
        </svg>
      </g>
    </svg>
  )
}
