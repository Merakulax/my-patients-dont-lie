// Decides when a reply counts as heard. voice.ts feeds it what the analyser saw.
export const playbackGraceMs = 800

export type PlaybackCheck = {
  stoppedAt: number | null
  heard: boolean
}
export type PlaybackAction = 'send' | 'wait' | 'give-up'

export const startPlaybackCheck = (): PlaybackCheck => ({
  stoppedAt: null,
  heard: false,
})

// Sound detected: `send` once the reply has stopped, `wait` while it still plays.
export function soundDetected(check: PlaybackCheck): PlaybackAction {
  check.heard = true
  return check.stoppedAt === null ? 'wait' : 'send'
}

// The output buffer stopped. Sound already heard is sent at once; otherwise keep listening for the grace period.
export function playbackStopped(
  check: PlaybackCheck,
  now: number,
): PlaybackAction {
  check.stoppedAt = now
  return check.heard ? 'send' : 'wait'
}

// A timer tick without sound.
export function playbackTick(
  check: PlaybackCheck,
  now: number,
): PlaybackAction {
  if (check.heard) return check.stoppedAt === null ? 'wait' : 'send'
  if (check.stoppedAt === null) return 'wait'
  return now - check.stoppedAt >= playbackGraceMs ? 'give-up' : 'wait'
}
