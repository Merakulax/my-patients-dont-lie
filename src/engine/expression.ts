import type { PatientCase } from './case/load'
import type { Decision, Emotion, HistoryTurn, Line } from './index'
import { acknowledgesCue } from './conversation'

export type Expression = { emotion: Emotion; concern?: Line }
export const attentive: Expression = { emotion: 'neutral' }

export function replyExpression(
  previous: Expression,
  patientCase: PatientCase,
  question: string,
  decision: Decision,
): Expression {
  const concern = decision.lines.find(
    (line) =>
      line.kind === 'clue' ||
      (line.kind === 'revealed' &&
        patientCase.byId.get(line.id)?.topic === 'worries'),
  )
  if (concern) return { emotion: 'concerned', concern }
  const outstanding = previous.concern
  if (outstanding) {
    // After a change of subject, a student can name and acknowledge the earlier worry.
    const q = question.toLowerCase()
    const subject = patientCase.cueSubjects.find((cue) => cue.words.test(q))
    if (subject && subject.cue !== outstanding.id) return previous
    if (
      decision.events.some((e) => e.kind === 'empathy') ||
      (subject && acknowledgesCue(q, outstanding, patientCase))
    )
      return { emotion: 'relieved' }
    return previous
  }
  if (decision.opening) return { emotion: decision.emotion }
  if (decision.lines.some((line) => line.kind === 'deflected'))
    return { emotion: 'guarded' }
  return attentive
}

// A voice release describes what may be said. Only audited lines describe what was said.
export function deliveredExpression(
  previous: Expression,
  turn: HistoryTurn & { audit?: { status: string; deviations: unknown[] } },
  patientCase: PatientCase,
): Expression {
  if (turn.deliveredAt === null || !turn.say.trim()) return previous
  if (
    turn.release &&
    (turn.audit?.status !== 'verified' || turn.audit.deviations.length)
  )
    return previous
  return replyExpression(previous, patientCase, turn.question, turn.decision)
}
