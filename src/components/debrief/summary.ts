import type { Grade } from '../../shared/session'

type Fact = Grade['facts'][number]

// A finding counts as uncovered when the patient actually said it in a reply
// that was delivered (`revealedAt` is set). Partly disclosed findings and
// findings that were only asked about do not count; they appear as missed with
// the report's own status label. This is the same rule the report uses for
// `unresolvedCritical`.
export const isUncovered = (fact: Pick<Fact, 'revealedAt'>) =>
  fact.revealedAt !== null

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

export function summarize(report: Pick<Grade, 'facts' | 'unresolvedCritical'>) {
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
  const topics: {
    name: string
    found: number
    total: number
    segments: boolean[]
  }[] = []
  for (const fact of report.facts) {
    let topic = topics.find((t) => t.name === fact.group)
    if (!topic) {
      topic = { name: fact.group, found: 0, total: 0, segments: [] }
      topics.push(topic)
    }
    const hit = isUncovered(fact)
    topic.total++
    topic.found += Number(hit)
    topic.segments.push(hit)
  }
  // Found segments fill from the left, like a progress bar: "1 of 2" reads
  // as the first half lit, whichever fact in the topic it was.
  for (const t of topics) t.segments.sort((a, b) => Number(b) - Number(a))
  // Unresolved critical findings first, then the rest in case order.
  const missedFacts = [
    ...report.facts.filter((f) => !isUncovered(f) && f.critical),
    ...report.facts.filter((f) => !isUncovered(f) && !f.critical),
  ]
  return { total, found, missed, critical, sentence, topics, missedFacts }
}
