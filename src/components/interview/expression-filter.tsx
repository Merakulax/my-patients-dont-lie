'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Emotion } from '@/shared/session'

const shapes = ['neutral', 'guarded', 'concerned', 'relieved'] as const
const head = { x: 240, y: 24, width: 296, height: 352 }

// The three map channels hold horizontal travel, vertical travel and skin shading.
// Mix these measurements before sampling the face, including when a new cue
// arrives halfway through the previous movement.
export function ExpressionFilter({
  id,
  folder,
  emotion,
  onReady,
}: {
  id: string
  folder: string
  emotion: Emotion
  onReady: (ready: boolean) => void
}) {
  const first = useRef<SVGFECompositeElement>(null)
  const second = useRef<SVGFECompositeElement>(null)
  const weights = useRef([1, 0, 0, 0])

  useEffect(() => {
    let mounted = true
    // SVG filter image load events vary across browsers. Decode the shared
    // resources before applying a displacement map to the visible portrait.
    const urls = [
      folder + '/neutral.webp',
      folder + '/motion/neutral.webp',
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
    const left = first.current!
    const right = second.current!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const from = weights.current.slice()
    const target = shapes.map((shape) => Number(shape === emotion))
    const start = performance.now()
    const duration = emotion === 'relieved' ? 720 : 400
    let frame = 0
    function draw(time: number) {
      const t = reduced.matches
        ? 1
        : Math.min(1, Math.max(0, (time - start) / duration))
      const eased = t * t * (3 - 2 * t)
      const w = target.map((end, i) => from[i] + (end - from[i]) * eased)
      weights.current = w
      left.k2.baseVal = w[0]
      left.k3.baseVal = w[1]
      right.k2.baseVal = w[2]
      right.k3.baseVal = w[3]
      if (t < 1) frame = requestAnimationFrame(draw)
    }
    function finish() {
      cancelAnimationFrame(frame)
      draw(start + duration)
    }
    if (from.every((w, i) => w === target[i])) return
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
      x="0"
      y="0"
      width="768"
      height="512"
      colorInterpolationFilters="sRGB"
    >
      <feFlood {...head} floodColor="#808080" result="neutral" />
      {shapes.slice(1).map((shape) => (
        <feImage
          key={shape}
          {...head}
          preserveAspectRatio="none"
          href={folder + '/motion/' + shape + '-map.png'}
          result={shape}
        />
      ))}
      <feComposite
        {...head}
        ref={first}
        in="neutral"
        in2="guarded"
        operator="arithmetic"
        k2="1"
        k3="0"
        result="first"
      />
      <feComposite
        {...head}
        ref={second}
        in="concerned"
        in2="relieved"
        operator="arithmetic"
        k2="0"
        k3="0"
        result="second"
      />
      <feComposite
        {...head}
        in="first"
        in2="second"
        operator="arithmetic"
        k2="1"
        k3="1"
        result="pose"
      />
      {/* 128 in the file is exactly zero travel. Map it to 0.5 in SVG. */}
      <feComponentTransfer {...head} in="pose" result="offsets">
        <feFuncR type="linear" slope={255 / 256} />
        <feFuncG type="linear" slope={255 / 256} />
      </feComponentTransfer>
      <feDisplacementMap
        {...head}
        in="SourceGraphic"
        in2="offsets"
        scale="48"
        xChannelSelector="R"
        yChannelSelector="G"
        result="face"
      />
      <feColorMatrix
        {...head}
        in="pose"
        values="0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 1 0"
        result="light"
      />
      <feComposite
        {...head}
        in="face"
        in2="light"
        operator="arithmetic"
        k2="1"
        k3={128 / 255}
        k4={-((128 / 255) ** 2)}
        result="expression"
      />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="expression" />
      </feMerge>
    </filter>
  )
}
