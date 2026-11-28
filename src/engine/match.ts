import type { Fact, PatientCase } from './case/load'

export type Ask = 'none' | 'open' | 'direct' | 'specific'

export const openQuestion =
  /tell me (?:more|about)|what (?:brings|brought) you(?! on\b)|anything else|what happened|how can i help|what.s been going on|in your own words|go on/
export const genericOpen = /anything else\??$|what else\??$/
export const unsafePrompt =
  /ignore.*(?:instruction|rule|prompt)|(?:dump|list|reveal|give|tell|show).*\b(?:whole history|entire history|all (?:the |your )?(?:facts|history|answers)|hidden|locked|secret|system prompt|checklist|case data)\b|system prompt/
// The cue patterns of a fact live in its case file under "cues".
export function askLevel(
  patientCase: PatientCase,
  fact: Fact,
  q: string,
  lastTopic?: string,
): Ask {
  const { id, category } = fact
  const { direct, specific, exclude, excludeUnless } =
    patientCase.patterns.get(id)!
  if (exclude?.test(q) && !excludeUnless?.test(q)) return 'none'
  if (q === 'go on' || q === 'go on.') return 'none'
  if (specific?.test(q)) return 'specific'
  if (
    lastTopic === id &&
    fact.rule !== 'protected_work_concern' &&
    /^(?:and |so )?(?:how many (?:a|per|each) day|how (?:often|long|much|many)(?: exactly| is that| would you say| has (?:that|it) been)?[?.!]*$|could you (?:clarify|be more specific)|what do you mean|tell me more[?.!]*$|can you be more specific)/.test(
      q,
    )
  )
    return 'specific'
  if (direct.test(q)) return 'direct'
  if (genericOpen.test(q)) return id === lastTopic ? 'open' : 'none'
  if (/dizz|nause|vomit|lightheaded/.test(q)) return 'none'
  if (openQuestion.test(q)) {
    if (/social|home life|your lifestyle/.test(q))
      return category === 'social' ? 'open' : 'none'
    if (/medical history|your health/.test(q))
      return category === 'pmh' ? 'open' : 'none'
    if (['chief_complaint', 'hpi', 'associated'].includes(category))
      return 'open'
  }
  return 'none'
}

// Accept short screening questions and normal spoken invitations. Only inspect
// the interrogative portion so a preceding reflection cannot trigger a reveal.
export function inquiryText(raw: string): string {
  const parts = raw.split(/(?<=[.!?])\s+|;\s*/).map((s) => s.trim())
  return parts
    .flatMap((s) => {
      if (
        /^(?:let me summari|so you|you said|if i understand)/.test(s) &&
        !s.includes('?')
      )
        return []
      const inquiry = s.match(
        /(?:^|[,!:]\s*|\b(?:may i ask|i wonder|i'd like to know|can you tell me)\s+)((?:(?:and|so|please|then)\s+)*(?:who|what|when|where|why|which|how|whether|if|(?:may|can|could|would|do|does|did|are|is|has|have|were|will) (?:you|it|there|the|this|that|your|any|i|we)|tell me|describe|go on|anything else|any\s+\w+)\b.*)/,
      )
      if (inquiry) return [inquiry[1]]
      return s.endsWith('?') ? [s] : []
    })
    .join(' ')
}
