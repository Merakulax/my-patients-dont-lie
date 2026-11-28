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
  const transcript = t.outputTranscript,
    model = t.audit.model
  const before = readSession(id)
  if (before.endedAt !== null) return Promise.resolve()
  const index = before.turns.findIndex((p) => p.id === t.id)
  if (index < 0) return Promise.resolve()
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
  const task = reviewer(
    t.release,
    t.question,
    transcript,
    [...new Set(established)].slice(-50),
    model,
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
      const s = readSession(id)
      const turn = s.turns.find((v) => v.id === t.id)
      if (
        s.endedAt !== null ||
        !turn ||
        !(turn.status === 'pending' || turn.status === 'delivered') ||
        turn.outputTranscript !== transcript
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
