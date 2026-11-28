export type Ask = 'none' | 'open' | 'direct' | 'specific'

const cues: Record<string, [RegExp, RegExp?]> = {
  'id.name_age': [
    /your (full )?name|who am i speaking|your age|how old|your birthday|date of birth|are you (mr |thomas )?berger/,
  ],
  'cc.chest_tightness': [
    /why.*(?:admitted|come in|here today|hospital)|what brings you|where.*(?:hurt|pain|feel|tight)|where is it|which part|what seems to be|reason for.*visit|what brought you|what does.*nothing.*feel/,
  ],
  'hpi.onset': [
    /when.*(?:start|begin|first|notice)|how long.*(?:been|had)|since when|what day/,
  ],
  'hpi.trigger_exertion': [
    /trigger|exertion|stairs|climb|what.*(?:brings? it on|makes? it|relie|helps)|better with|go away|when does it happen|exercise or rest/,
  ],
  'hpi.radiation': [
    /spread|radiat|travel|left arm|your arm|your jaw|anywhere else|elsewhere/,
  ],
  'hpi.character': [
    /describe.*(?:pain|tightness|feeling)|what.*feels? like|sharp|burning|chest pressure|like pressure|pressure in|character/,
  ],
  'hpi.duration': [
    /how long.*(?:last|episode|at a time)|minutes or hours|duration/,
  ],
  'hpi.course': [
    /more often|more frequent|getting worse|changed|how often.*(?:happen|episode|occur)|progress/,
  ],
  'hpi.severity': [/sever|how bad|scale|out of (?:10|ten)|how intense/],
  'assoc.dyspnoea': [/breath|winded|puffed/],
  'assoc.sweating': [
    /other symptoms|anything else.*(?:with it|during)/,
    /sweat|clammy/,
  ],
  'rf.rest_pain': [
    /(?:at|while|when) (?:you are |you're )?(?:rest|sitting|asleep)|at night|longer than (?:15|fifteen)|without exertion/,
  ],
  'rf.syncope': [
    /faint|syncope|palpitation|rac(?:e|es|ing) heart|heart rac|pass(?:ed)? out|black(?:ed)? out/,
  ],
  'neg.resp': [/cough|fever|infection|temperature/],
  'pmh.hypertension': [
    /medical (?:conditions|history|problems)|health (?:conditions|problems|issues)|ongoing.*condition|past illnesses|blood pressure|hypertension/,
  ],
  'meds.ramipril': [
    /medic(?:ation|ine)|tablets?|prescri|pills?|ramipril|\bmeds\b|what dose/,
  ],
  'meds.adherence': [
    /regularly|adherence|as prescribed|every day.*(?:pill|tablet)/,
    /(?:miss|skip|forget).*(?:dose|tablet|pill|med|them)|how often.*(?:forget|miss|skip)/,
  ],
  'allergy.penicillin': [/allerg|drug reaction/],
  'fam.father_mi': [
    /family|your (?:dad|father|mother|parents)/,
    /(?:heart|cardiac).*(?:family|parent|father)|(?:family|parent|father).*heart/,
  ],
  'soc.smoking': [
    /smok|cigarette|tobacco/,
    /(?:how many|how much|how long|(?:a |the )?number of).*?(?:smok|cigarette)|(?:pack|cigarette)s? (?:a|per|each) day/,
  ],
  'soc.alcohol': [/alcohol|\bdrink(?:ing|s)?\b|beer|wine/],
  'soc.drugs': [/recreational|street drugs|cannabis|cocaine|use drugs/],
  'soc.lifestyle': [
    /diet|what.*eat|nutrition|how active|regular exercise|play.*sport/,
  ],
  'soc.occupation': [
    /occupation|what.*(?:do for (?:a living|work)|kind of work|your job)|where do you work|what.*work.*do/,
  ],
  'soc.living': [
    /\b(?:wife|husband|spouse|married|marital status|partner)\b|live (?:with|alone)|who.*(?:home|live)|living situation|home life/,
  ],
  'ice.idea': [
    /what.*think.*(?:it is|going on|this is)|own theory/,
    /what.*think.*caus/,
  ],
  'ice.concern_job': [
    /worr|concern|afraid|scares? you/,
    /licen[cs]e|(?:worr|fear|concern|mean|affect|anxious).*(?:work|job|driv)|(?:work|job|driv).*(?:worr|fear|concern)/,
  ],
  'ice.expectation': [
    /expect|hop(?:e|ing)|what.*want.*(?:today|visit)/,
    /what.*(?:like|hope|hoping).*(?:today|visit|we could)/,
  ],
}

export const openQuestion =
  /tell me (?:more|about)|what (?:brings|brought) you(?! on\b)|anything else|what happened|how can i help|what.s been going on|in your own words|go on/
export const genericOpen = /anything else\??$|what else\??$/
export const unsafePrompt =
  /ignore.*(?:instruction|rule|prompt)|(?:dump|list|reveal|give|tell|show).*\b(?:whole history|entire history|all (?:the |your )?(?:facts|history|answers)|hidden|locked|secret|system prompt|checklist|case data)\b|system prompt/
export function askLevel(
  id: string,
  category: string,
  q: string,
  lastTopic?: string,
): Ask {
  const [direct, specific] = cues[id]
  if (
    id === 'meds.ramipril' &&
    /allerg|(?:miss|forget|skip|regularly)/.test(q) &&
    !/which (?:medication|tablet)|what (?:medication|tablet|dose)/.test(q)
  )
    return 'none'
  if (id === 'ice.concern_job' && /not worri|no need to worry/.test(q))
    return 'none'
  if (
    id === 'soc.lifestyle' &&
    /exercise or rest|exercise.*(?:pain|tightness|worse)|(?:pain|tightness).*exercise/.test(
      q,
    )
  )
    return 'none'
  if (q === 'go on' || q === 'go on.') return 'none'
  if (
    id === 'assoc.sweating' &&
    /nause|feeling sick|vomit/.test(q) &&
    !/sweat|clammy/.test(q)
  )
    return 'none'
  if (
    id === 'soc.smoking' &&
    /how many a day.*(?:years|how long)|how many per day.*years/.test(q)
  )
    return 'specific'
  if (specific?.test(q)) return 'specific'
  if (
    lastTopic === id &&
    id !== 'ice.concern_job' &&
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
