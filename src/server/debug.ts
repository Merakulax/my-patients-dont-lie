import type { Session, Turn } from './records'

// The debug view contains locked facts. It is only served when ROUNDS_DEBUG=1.
export const debugEnabled = () => process.env.ROUNDS_DEBUG === '1'

export function debugView(s: Session) {
  const since = (at?: number | null) => (at == null ? null : at - s.startedAt)
  const gap = (from: number | null, to: number | null) =>
    from === null || to === null ? null : to - from
  const turn = (t: Turn) => {
    const speechEnd = since(t.createdAt)
    const decided = since(t.approvedAt)
    const audioStarted = since(t.streamStartedAt)
    return {
      id: t.id,
      input: t.input,
      status: t.status,
      question: t.question,
      inputTranscript: t.inputTranscript ?? null,
      intent: t.intent
        ? { mode: t.intent.mode, topics: t.intent.topics }
        : null,
      intentSource: t.intentSource ?? null,
      decisionQuestionSource: t.decisionQuestionSource ?? null,
      emotion: t.decision.emotion,
      rapportBefore: t.decision.rapportBefore,
      rapportAfter: t.decision.rapportAfter,
      events: t.decision.events,
      matches: t.decision.matches
        .filter((m) => m.ask !== 'none')
        .map(({ id, ask, probability, roll, unlocked }) => ({
          id,
          ask,
          probability,
          roll,
          unlocked,
        })),
      permissions: (t.release?.permissions ?? []).map(
        ({ id, kind, meaning }) => ({ id, kind, meaning }),
      ),
      guidance: t.release?.guidance ?? null,
      outputTranscript: t.outputTranscript ?? null,
      audit: t.audit
        ? {
            status: t.audit.status,
            supported: t.audit.supported,
            deviations: t.audit.deviations,
          }
        : null,
      timings: {
        speechEnd,
        decided,
        audioStarted,
        heard: since(t.heardAt),
        delivered: since(t.deliveredAt),
        gateMs: gap(speechEnd, decided),
        speakMs: gap(decided, audioStarted),
        latencyMs: t.latencyMs ?? null,
      },
    }
  }
  return {
    session: {
      id: s.id,
      mode: s.mode,
      seed: s.state.seed,
      model: s.model ?? null,
      transcriptionModel: s.transcriptionModel ?? null,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
    },
    turns: s.turns.map(turn),
  }
}
