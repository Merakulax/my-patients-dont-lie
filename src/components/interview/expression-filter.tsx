'use client'

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Emotion } from '@/shared/session'
import { stillField } from './facial-performance'

const shapes = ['neutral', 'guarded', 'concerned', 'relieved'] as const
const camera = { x: 0, y: 0, width: 768, height: 512 }

// The three map channels hold horizontal travel, vertical travel and skin shading.
// Mix these measurements before sampling the face, including when a new cue
// arrives halfway through the previous movement.
type MixRefs = [SVGFECompositeElement | null, SVGFECompositeElement | null]

function PoseMix({ zone, nodes }: { zone: string; nodes: RefObject<MixRefs> }) {
  return (
    <>
      <feComposite
        ref={(el) => {
          nodes.current[0] = el
        }}
        in="neutral"
        in2="guarded"
        operator="arithmetic"
        k2="1"
        k3="0"
        result={zone + 'First'}
      />
      <feComposite
        ref={(el) => {
          nodes.current[1] = el
        }}
        in="concerned"
        in2="relieved"
        operator="arithmetic"
        k2="0"
        k3="0"
        result={zone + 'Second'}
      />
      <feComposite
        in={zone + 'First'}
        in2={zone + 'Second'}
        operator="arithmetic"
        k2="1"
        k3="1"
        result={zone}
      />
    </>
  )
}

export function ExpressionFilter({
  id,
  folder,
  emotion,
  posture,
  features,
  onReady,
}: {
  id: string
  folder: string
  emotion: Emotion
  posture: RefObject<SVGFEColorMatrixElement | null>
  features: RefObject<SVGFEColorMatrixElement | null>
  onReady: (ready: boolean) => void
}) {
  const upper = useRef<MixRefs>([null, null])
  const lower = useRef<MixRefs>([null, null])
  const weights = useRef([
    [1, 0, 0, 0],
    [1, 0, 0, 0],
  ])

  useEffect(() => {
    let mounted = true
    // SVG filter image load events vary across browsers. Decode the shared
    // resources before applying a displacement map to the visible portrait.
    const urls = [
      folder + '/neutral.webp',
      folder + '/motion/performance.webp',
      folder + '/motion/posture.png',
      folder + '/motion/features.png',
      ...shapes
        .slice(1)
        .map((shape) => folder + '/motion/' + shape + '-map.png'),
    ]
    Promise.all(
      urls.map((url) => {
        const image = new Image()
        image.src = url
        return image.decode()
      }),
    ).then(
      () => {
        if (mounted) onReady(true)
      },
      () => {
        if (mounted) onReady(false)
      },
    )
    return () => {
      mounted = false
    }
  }, [folder, onReady])

  useLayoutEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const from = weights.current.map((row) => row.slice())
    const target = shapes.map((shape) => Number(shape === emotion))
    if (from.every((row) => row.every((w, i) => w === target[i]))) return
    const start = performance.now()
    // A worried brow leads the mouth. On relief, the eyes soften and the
    // smile takes longer to unfold. A guarded patient sets the jaw first.
    const delays = emotion === 'guarded' ? [70, 0] : [0, 95]
    const durations = emotion === 'relieved' ? [470, 720] : [330, 450]
    let frame = 0
    function draw(now: number) {
      let moving = false
      for (const [zone, nodes] of [upper.current, lower.current].entries()) {
        const t = reduced.matches
          ? 1
          : Math.max(
              0,
              Math.min(1, (now - start - delays[zone]) / durations[zone]),
            )
        const eased = t * t * (3 - 2 * t)
        const w = target.map(
          (end, i) => from[zone][i] + (end - from[zone][i]) * eased,
        )
        weights.current[zone] = w
        nodes[0]!.k2.baseVal = w[0]
        nodes[0]!.k3.baseVal = w[1]
        nodes[1]!.k2.baseVal = w[2]
        nodes[1]!.k3.baseVal = w[3]
        moving ||= t < 1
      }
      if (moving) frame = requestAnimationFrame(draw)
    }
    function finish() {
      cancelAnimationFrame(frame)
      draw(Infinity)
    }
    draw(start)
    reduced.addEventListener('change', finish)
    return () => {
      cancelAnimationFrame(frame)
      reduced.removeEventListener('change', finish)
    }
  }, [emotion])

  return (
    <filter
      id={id}
      filterUnits="userSpaceOnUse"
      primitiveUnits="userSpaceOnUse"
      {...camera}
      colorInterpolationFilters="sRGB"
    >
      <feFlood floodColor="#808080" result="neutral" />
      {shapes.slice(1).map((shape) => (
        <feImage
          key={shape}
          {...camera}
          preserveAspectRatio="none"
          href={folder + '/motion/' + shape + '-map.png'}
          result={shape}
        />
      ))}
      <PoseMix zone="upperPose" nodes={upper} />
      <PoseMix zone="lowerPose" nodes={lower} />
      <feImage
        {...camera}
        href={folder + '/motion/posture.png'}
        result="bodyWeights"
      />
      <feComponentTransfer in="bodyWeights" result="lowerMask">
        <feFuncA type="linear" slope="2" intercept="-1" />
      </feComponentTransfer>
      <feComposite
        in="lowerPose"
        in2="lowerMask"
        operator="in"
        result="maskedLower"
      />
      <feComposite
        in="maskedLower"
        in2="upperPose"
        operator="over"
        result="pose"
      />
      <feColorMatrix
        ref={posture}
        in="bodyWeights"
        values={stillField}
        result="bodyTravel"
      />
      <feImage
        {...camera}
        href={folder + '/motion/features.png'}
        result="featureWeights"
      />
      <feColorMatrix
        ref={features}
        in="featureWeights"
        values={stillField}
        result="featureTravel"
      />
      <feComposite
        in="bodyTravel"
        in2="featureTravel"
        operator="arithmetic"
        k2="1"
        k3="1"
        k4={-128 / 255}
        result="liveTravel"
      />
      <feComposite
        in="pose"
        in2="liveTravel"
        operator="arithmetic"
        k2="1"
        k3="1"
        k4={-128 / 255}
        result="combined"
      />
      {/* 128 in the file is exactly zero travel. Map it to 0.5 in SVG. */}
      <feComponentTransfer in="combined" result="offsets">
        <feFuncR type="linear" slope={255 / 256} />
        <feFuncG type="linear" slope={255 / 256} />
      </feComponentTransfer>
      <feDisplacementMap
        in="SourceGraphic"
        in2="offsets"
        scale="48"
        xChannelSelector="R"
        yChannelSelector="G"
        result="face"
      />
      <feColorMatrix
        in="combined"
        values="0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0"
        result="light"
      />
      <feComposite
        in="face"
        in2="light"
        operator="arithmetic"
        k2="1"
        k3={128 / 255}
        k4={-((128 / 255) ** 2)}
      />
    </filter>
  )
}
