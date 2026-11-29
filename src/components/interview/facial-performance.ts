import type { Activity, MouthPose } from '@/client/voice'
import type { Emotion } from '@/shared/session'

export const stillField =
  '0 0 0 0 0.50196  0 0 0 0 0.50196  0 0 0 0 0.50196  0 0 0 0 1'

export type FacialCue = {
  emotion: Emotion
  activity: Activity
  sampleMouth?: () => MouthPose | null
}

const smooth = (t: number) => t * t * (3 - 2 * t)
const limit = (t: number) => Math.max(0, Math.min(1, t))

// The static RGB fields give each camera pixel three weights. The coefficients
// below are inverse-sampling distances in source-photo pixels, with 48 pixels
// represented by the full colour range of the expression displacement map.
function field(dx: number[], dy: number[], cheekLift = 0, light = 0) {
  const row = (v: number[]) =>
    v.map((value) => (-value / 48).toFixed(4)).join(' ')
  // The cheek weight is stored in the upper half of the alpha range.
  return (
    row(dx) +
    ' 0 0.50196 ' +
    row(dy) +
    ' ' +
    ((-2 * cheekLift) / 48).toFixed(4) +
    ' ' +
    (128 / 255 + cheekLift / 48).toFixed(5) +
    ` ${(-light).toFixed(4)} 0 ${(2 * light).toFixed(4)} 0 0.50196 0 0 0 0 1`
  )
}

export function animateFace(
  face: SVGSVGElement,
  posture: SVGFEColorMatrixElement,
  features: SVGFEColorMatrixElement,
  dense: boolean,
  read: () => FacialCue,
) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const style = face.style
  const seed = Math.random() * Math.PI * 2
  let frame = 0
  let lastTime = 0
  let elapsed = 0
  let aperture = 0
  let roundness = 0
  let accent = 0
  let phraseLevel = 0
  let brow = 0
  let cheek = 0
  let shoulders = 0
  let gazeX = 0,
    gazeY = 0,
    aimX = 0,
    aimY = 0
  let headX = 0,
    headY = 0,
    tilt = 0
  let nextLook = 1.2,
    away = false
  let nextBlink = 2 + Math.random() * 2,
    blinkStart = -10
  let lastCue = read(),
    gestureStart = -10
  let oldBody = '',
    oldFeatures = ''
  function draw(time: number) {
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.08) : 0
    lastTime = time
    elapsed += dt
    const cue = read()
    const follow = (a: number, b: number, seconds: number) =>
      a + (b - a) * (1 - Math.exp(-dt / seconds))
    const voice = cue.sampleMouth?.()
    const level = voice?.openness ?? 0
    aperture = cue.sampleMouth
      ? follow(aperture, level, level > aperture ? 0.024 : 0.042)
      : 0
    roundness = follow(roundness, voice?.rounded ?? 0, 0.055)
    const column = Math.round(aperture * (dense ? 20 : 5))
    style.setProperty('--mouth-x', -176 * column + 'px')
    style.setProperty(
      '--mouth-y',
      -112 * Math.round(roundness * (dense ? 4 : 1)) + 'px',
    )

    if (dense) {
      const thinking = cue.activity === 'thinking'
      const concerned = cue.emotion === 'concerned'
      const relieved = cue.emotion === 'relieved'
      if (cue.emotion !== lastCue.emotion) {
        gestureStart = elapsed
        nextLook = elapsed
        if (elapsed - blinkStart > 1.8)
          nextBlink = Math.min(nextBlink, elapsed + 0.22)
      } else if (cue.activity !== lastCue.activity) {
        nextLook = elapsed
        if (cue.activity === 'student') away = true
      }
      lastCue = cue
      if (elapsed >= nextLook) {
        away = thinking || (!away && Math.random() < (concerned ? 0.78 : 0.58))
        const side = Math.random() < 0.5 ? -1 : 1
        aimX = away
          ? side * (1.2 + Math.random() * 1.2)
          : (Math.random() - 0.5) * 0.6
        aimY = away ? (thinking || concerned ? 1.6 : -0.6) : 0
        nextLook =
          elapsed +
          (away ? 0.48 + Math.random() * 0.85 : 1.5 + Math.random() * 2.5)
      }
      if (elapsed >= nextBlink) {
        blinkStart = elapsed
        nextBlink = elapsed + 2.8 + Math.random() * 3.3
      }
      const ms = (elapsed - blinkStart) * 1000
      const lid =
        ms < 55 ? smooth(limit(ms / 55)) : 1 - smooth(limit((ms - 69) / 86))
      style.setProperty('--eye-x', -176 * Math.round(lid * 20) + 'px')
      gazeX = follow(gazeX, aimX, 0.038)
      gazeY = follow(gazeY, aimY, 0.046)
      accent = follow(accent, level, level > accent ? 0.1 : 0.24)
      phraseLevel = follow(phraseLevel, level, 0.55)
      const emphasis = Math.max(0, accent - phraseLevel)
      const breath = Math.sin(
        elapsed * 1.49 + seed + 0.22 * Math.sin(elapsed * 0.53 + seed),
      )
      const age = elapsed - gestureStart
      // One head movement follows the delivered cue. Eyes reach their target
      // first; the neck and shoulders take longer to settle.
      const nod =
        age < 1.2
          ? Math.exp(-(((age - 0.31) / 0.19) ** 2)) -
            0.2 * Math.exp(-(((age - 0.68) / 0.22) ** 2))
          : 0
      headX = follow(
        headX,
        aimX * 1.85 +
          (concerned ? -2.4 : 0.6) +
          0.7 * Math.sin(elapsed * 0.73 + seed),
        0.37,
      )
      headY = follow(
        headY,
        aimY * 1.15 +
          (relieved ? 1.8 : 0) +
          nod * (relieved ? 6 : 3.4) -
          accent * 1.9 -
          emphasis * 2.4,
        0.17,
      )
      tilt = follow(
        tilt,
        (concerned ? -2.9 : relieved ? 2.1 : -0.5) + headX * 0.48,
        0.44,
      )
      shoulders = follow(shoulders, breath * 2.1 + (relieved ? 2 : 0), 0.22)
      const body = field(
        [headX + tilt, headX * 0.12, 0],
        [headY - tilt + breath * 0.5, shoulders, tilt * 2],
        0,
        headX * 0.003,
      )
      brow = follow(
        brow,
        -accent * 1.2 - emphasis * 3.2 + (concerned ? -1 : 0) - nod * 1.5,
        0.09,
      )
      cheek = follow(
        cheek,
        (relieved ? -1.8 : concerned ? 0.55 : 0) - accent * 0.75,
        0.17,
      )
      const detail = field(
        [0, 0, gazeX * (1 - lid)],
        [brow, aperture * 3.2 + accent * 1.2, gazeY * (1 - lid)],
        cheek,
      )
      if (oldBody !== body) posture.setAttribute('values', body)
      if (oldFeatures !== detail) features.setAttribute('values', detail)
      oldBody = body
      oldFeatures = detail
    }
    frame = requestAnimationFrame(draw)
  }
  function stop() {
    cancelAnimationFrame(frame)
    for (const name of ['--mouth-x', '--mouth-y', '--eye-x'])
      style.removeProperty(name)
    posture.setAttribute('values', stillField)
    features.setAttribute('values', stillField)
    oldBody = oldFeatures = ''
    aperture = roundness = accent = lastTime = 0
  }
  function sync() {
    stop()
    if (!reduced.matches && !document.hidden)
      frame = requestAnimationFrame(draw)
  }
  sync()
  document.addEventListener('visibilitychange', sync)
  reduced.addEventListener('change', sync)
  return () => {
    stop()
    document.removeEventListener('visibilitychange', sync)
    reduced.removeEventListener('change', sync)
  }
}
