// What a visit of a given length can fairly ask of a student. The start card,
// the History ring and its legend all read these two numbers, so the goal a
// student is shown and the score they get cannot drift apart.

type Visit = { minutes: number; findings: number }

// The goal on the lesson card: about one finding per 75 seconds, at least 3,
// never more than the visit holds.
export function findingGoal({ minutes, findings }: Visit) {
  return Math.min(findings, Math.max(3, Math.round(minutes * 0.8)))
}

// The target a full History ring stands for: twice the goal, and never fewer
// than the critical findings. A short visit is a hand-picked list already, so
// its target is the whole list.
export function findingTarget(
  visit: Visit & { critical: number; quick?: boolean },
) {
  if (visit.quick) return visit.findings
  return Math.min(
    visit.findings,
    Math.max(visit.critical, 2 * findingGoal(visit)),
  )
}
