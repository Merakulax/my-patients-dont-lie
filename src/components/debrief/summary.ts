import type { Grade } from '../../shared/session'
import {
  SKILLS,
  isFactSkill,
  skillForCategory,
  skillForDimension,
  type SkillId,
} from '../../student/model'

type Fact = Grade['facts'][number]

// A finding counts as uncovered when the patient actually said it in a reply
// that was delivered (`revealedAt` is set). Partly disclosed findings and
// findings that were only asked about do not count; they appear as missed with
// the report's own status label. This is the same rule the report uses for
// `unresolvedCritical`.
export const isUncovered = (fact: Pick<Fact, 'revealedAt'>) =>
  fact.revealedAt !== null

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export function summarize(
  report: Pick<Grade, 'facts' | 'unresolvedCritical'> & {
    // Absent in reports stored before the target existed.
    scope?: { target?: number; targetFound?: number }
  },
) {
  const total = report.facts.length
  const found = report.facts.filter(isUncovered).length
  const missed = total - found
  const critical = report.unresolvedCritical.length
  const rest =
    missed === 1
      ? 'The one you missed is below, with a question that opens it.'
      : `The ${missed} you missed are below, each with a question that opens it.`
  const sentence = !missed
    ? 'You found every finding.'
    : critical
      ? `You missed ${critical} critical ${plural(critical, 'finding', 'findings')}. ${rest}`
      : rest
  // Unresolved critical findings first, then the rest in case order.
  const missedFacts = [
    ...report.facts.filter((f) => !isUncovered(f) && f.critical),
    ...report.facts.filter((f) => !isUncovered(f) && !f.critical),
  ]
  // Shown at the top of the debrief: a high score must not hide these.
  const safety = critical
    ? `${critical} critical ${plural(critical, 'finding is', 'findings are')} still open. ${plural(critical, 'It is', 'They are')} marked Critical below, each with a question that opens it.`
    : null
  return {
    total,
    found,
    missed,
    critical,
    sentence,
    safety,
    missedFacts,
    target: report.scope?.target,
    targetFound: report.scope?.targetFound,
  }
}

// What to do next time, on the same footing as the takeaways in the reveal.
export function tryNext(fact: Pick<Fact, 'hint'>, skill: string) {
  const hint = fact.hint?.trim()
  if (!hint) return { eyebrow: 'Next time', text: `Ask more about ${skill}` }
  return hint.endsWith('?')
    ? { eyebrow: 'Try asking', text: `“${hint}”` }
    : { eyebrow: 'Try this', text: hint }
}

type Dimension = Grade['dimensions'][number]

// Statuses where the patient brushed a question off and the student moved on.
const DEFLECTED = ['deflection_accepted', 'smoking_acknowledged']

export type SkillArea = {
  id: SkillId
  name: string
  explanation: string
  kind: 'facts' | 'dimensions'
  // False when this session graded nothing for the skill (a quick case).
  inSession: boolean
  found: Fact[]
  // Unresolved critical findings first, then the rest in case order.
  missed: Fact[]
  // Uncovered findings that lie outside a quick round's scope.
  extra: Fact[]
  dimensions: Dimension[]
  // Facts: "3 of 5". Dimensions: the mean score, "3.7 / 5".
  count: string
  segments: boolean[]
  // How much of the skill this session showed, 0 to 1.
  share: number
  critical: number
  deflected: number
  open: boolean
}

// How many critical sections open at first. More reads as a wall of red.
const OPEN_AT_MOST = 2

// The findings page groups everything by the six skills of the student model,
// in their usual order; skills this session did not grade go last.
export function bySkill(
  report: Pick<Grade, 'facts' | 'alsoFound' | 'dimensions' | 'efficiency'>,
): SkillArea[] {
  const areas = SKILLS.map(({ id, name, explanation }): SkillArea => {
    if (isFactSkill(id)) {
      const facts = report.facts.filter(
        (f) => skillForCategory(f.category) === id,
      )
      const found = facts.filter(isUncovered)
      const missed = [
        ...facts.filter((f) => !isUncovered(f) && f.critical),
        ...facts.filter((f) => !isUncovered(f) && !f.critical),
      ]
      return {
        id,
        name,
        explanation,
        kind: 'facts',
        inSession: facts.length > 0,
        found,
        missed,
        extra: report.alsoFound.filter(
          (f) => skillForCategory(f.category) === id,
        ),
        dimensions: [],
        count: `${found.length} of ${facts.length}`,
        // Found segments fill from the left, like a progress bar.
        segments: facts.map((_, i) => i < found.length),
        share: facts.length ? found.length / facts.length : 1,
        critical: missed.filter((f) => f.critical).length,
        deflected: missed.filter((f) => DEFLECTED.includes(f.status)).length,
        open: false,
      }
    }
    const dimensions = report.dimensions.filter(
      (d) => skillForDimension(d.name) === id,
    )
    // Efficiency joins structure, as it does for the skill level.
    const scores = dimensions.map((d) => d.score)
    if (id === 'structure') scores.push(1 + (report.efficiency / 100) * 4)
    const mean = scores.length
      ? scores.reduce((a, b) => a + b, 0) / scores.length
      : 0
    return {
      id,
      name,
      explanation,
      kind: 'dimensions',
      inSession: dimensions.length > 0,
      found: [],
      missed: [],
      extra: [],
      dimensions,
      count: `${mean.toFixed(1)} / 5`,
      segments: [0, 1, 2, 3].map((i) => i < Math.round(mean - 1)),
      share: scores.length ? (mean - 1) / 4 : 1,
      critical: 0,
      deflected: 0,
      open: false,
    }
  })
  const graded = areas.filter((a) => a.inSession)
  const urgent = [...graded]
    .filter((a) => a.critical > 0)
    .sort((a, b) => b.critical - a.critical)
    .slice(0, OPEN_AT_MOST)
  if (urgent.length) for (const a of urgent) a.open = true
  else {
    const weakest = [...graded]
      .filter((a) => a.share < 1)
      .sort((a, b) => a.share - b.share)[0]
    if (weakest) weakest.open = true
  }
  return [...graded, ...areas.filter((a) => !a.inSession)]
}
