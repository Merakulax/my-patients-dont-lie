import { readSession, save, type Turn } from './records'
import { auditSpeech } from './speech-audit'
import type { SpeechAudit } from '../scoring/claims'
import type { Release } from '../engine/disclosure'
import type { Line } from '../engine'

type Reviewer = (
  release: Release,
  question: string,
  transcript: string,
  established: string[],
  model: string,
  caseId?: string,
) => Promise<{ audit: SpeechAudit; lines: Line[] }>
const scope = globalThis as typeof globalThis & {
  roundsSpeechReviews?: Map<string, Promise<void>>
}
const inFlight = (scope.roundsSpeechReviews ??= new Map())

// Review begins during playback. Always reload the ledger after network I/O to preserve newer turns and interruptions.
export function reviewTurn(
  id: string,
  t: Turn,
  reviewer: Reviewer = auditSpeech,
): Promise<void> {
  const key = id + '/' + t.id
  const running = inFlight.get(key)
  if (running) return running
  if (
    !t.release ||
    !t.outputTranscript ||
    !t.audit ||
    t.audit.status === 'verified'
  )
    return Promise.resolve()
  const release = t.release,
    transcript = t.outputTranscript,
    model = t.audit.model
  const first = readSession(id)
  if (first.endedAt !== null) return Promise.resolve()
  const position = first.turns.findIndex((p) => p.id === t.id)
  if (position < 0) return Promise.resolve()
  // The caller's copy can be older than the ledger: another review may have finished meanwhile.
  const settled = (stored: Turn) =>
    stored.audit?.status === 'verified' &&
    stored.outputTranscript === transcript
  if (settled(first.turns[position])) return Promise.resolve()
  // Only earlier turns are awaited, so a review can never wait on itself or on a later turn.
  const earlier = first.turns
    .slice(0, position)
    .map((p) => inFlight.get(id + '/' + p.id))
    .filter((p): p is Promise<void> => !!p)
  const run = (): Promise<Awaited<ReturnType<Reviewer>> | null> | null => {
    const before = readSession(id)
    if (before.endedAt !== null) return null
    const index = before.turns.findIndex((p) => p.id === t.id)
    if (index < 0) return null
    const now = before.turns[index]
    // Interrupted or verified while waiting for an earlier review: nothing left to check.
    if (
      !(now.status === 'pending' || now.status === 'delivered') ||
      settled(now)
    )
      return null
    const established = before.turns
      .slice(0, index)
      .filter(
        (p) =>
          p.deliveredAt !== null &&
          p.audit?.status === 'verified' &&
          !p.audit.deviations.length,
      )
      .flatMap((p) => [
        ...p.decision.lines.map((l) => l.text),
        ...p.audit!.supported.map((v) => v.quote),
      ])
    return reviewer(
      release,
      t.question,
      transcript,
      [...new Set(established)].slice(-50),
      model,
      before.profile,
    )
  }
  // Start at once when nothing earlier is running, so the reviewer is called synchronously.
  const task = (
    earlier.length
      ? Promise.allSettled(earlier).then(run)
      : new Promise<Awaited<ReturnType<typeof run>>>((resolve) =>
          resolve(run()),
        )
  )
    .catch(() => ({
      audit: {
        status: 'unavailable' as const,
        model,
        supported: [],
        deviations: [],
      },
      lines: [] as Line[],
    }))
    .then((result) => {
      if (!result) return
      const s = readSession(id)
      const turn = s.turns.find((v) => v.id === t.id)
      if (
        s.endedAt !== null ||
        !turn ||
        !(turn.status === 'pending' || turn.status === 'delivered') ||
        turn.outputTranscript !== transcript ||
        (settled(turn) && result.audit.status !== 'verified')
      )
        return
      turn.audit = result.audit
      turn.decision.lines = result.lines
      save(s)
    })
    .finally(() => {
      inFlight.delete(key)
    })
  inFlight.set(key, task)
  return task
}
