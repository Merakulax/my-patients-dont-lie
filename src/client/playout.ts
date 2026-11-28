// A small playout cushion so the first packets of a reply after silence do not
// stutter. The value is the buffer length in milliseconds; 0 leaves the
// browser's default untouched.
export function playoutDelayMs(raw: string | undefined) {
  if (raw === undefined || raw.trim() === '') return 200
  const ms = Number(raw)
  return Number.isFinite(ms) && ms >= 0 ? Math.min(ms, 4000) : 200
}

export function applyPlayoutDelay(
  receiver: { jitterBufferTarget?: number | null } | undefined,
  ms: number,
) {
  if (!receiver || ms <= 0 || !('jitterBufferTarget' in receiver)) return false
  try {
    receiver.jitterBufferTarget = ms
    return true
  } catch {
    return false
  }
}
