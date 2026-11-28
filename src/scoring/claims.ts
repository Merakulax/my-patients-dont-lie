// The parts of a fact share its weight. They can be elicited on separate turns.
export function claimParts(fact: {
  truth: string
  parts?: string[]
}): string[] {
  return fact.parts ?? [fact.truth]
}
export type SupportedPart = { id: string; part: number; quote: string }
export type SpeechAudit = {
  status: 'pending' | 'verified' | 'unavailable'
  model: string
  supported: SupportedPart[]
  deviations: string[]
}
