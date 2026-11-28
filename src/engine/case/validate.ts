// The shape of a file in cases/ and the checks it has to pass before the engine uses it.
export const rules = [
  // Only a specific question with a number or duration opens the smoking history.
  'smoking_quantity_gate',
  // A worry about work that only a specific question with rapport can open.
  'protected_work_concern',
  // Voice evidence for diet and exercise is checked passage by passage.
  'lifestyle_habits',
] as const
export type Rule = (typeof rules)[number]
// Topic names the classifier uses without a fact behind them.
export const reservedTopics = ['presenting_story', 'previous_subject', 'other']
const restatementKinds = [
  'amount_and_duration',
  'duration',
  'amount',
  'daily',
  'plain',
] as const

export type EmotionalCue = {
  text: string
  fires_on: string
  meaning: string
  acknowledged_reply?: string
}
export type Fact = {
  id: string
  category: string
  topic: string
  rule?: Rule
  clinical_weight: number
  difficulty: number
  patient_relevance: string
  red_flag: boolean
  truth: string
  parts?: string[]
  revealed_meaning?: string
  patient_says: string
  complete_wording?: string
  cue: string
  specific_cue: string
  cues: {
    direct: string
    specific?: string
    exclude?: string
    exclude_unless?: string
  }
  deflection: string | null
  guarded_meaning?: string
  guarded_wording?: string[] | { specific: string[]; other: string[] }
  frequency_meaning?: string
  restatements?: Record<
    (typeof restatementKinds)[number],
    { say: string[]; meaning?: string }
  >
  voice_guidance?: string
  emotional_cue: EmotionalCue | null
  debrief_hint: string
  quiz?: QuizItem
}
// A recall question for the quiz after the interview. It is only asked once
// the student has heard this fact, so it may name what the fact is about.
// "wrong" holds three answers that are false for this patient.
export type QuizItem = {
  question: string
  answer: string
  wrong: string[]
}
export type CaseFile = {
  case_id: string
  grading_id: string
  area: string
  true_diagnosis: string
  differentials: string[]
  demographics: { name: string; age: number; sex: string; occupation: string }
  setting: string
  persona: {
    traits: string[]
    style: Record<string, string>
    emotion_start: { emotion: string; intensity: number }
    emotion_triggers: { on: string; emotion: string; delta: number }[]
    rapport_start: number
    rapport_threshold: number
    opening_facts: string[]
    address_cue?: string
    cue_subjects?: { cue: string; words: string }[]
    voice: {
      name: string
      role: string
      speaker: string
      opening_guidance: string
      short_opening_guidance?: string
      public_context: string
      transcription_keywords: string[]
    }
  }
  opening_line: string
  facts: Fact[]
  consistency_rules: string[]
  time_budget_s: number
  quick?: { time_budget_s: number; fact_ids: string[] }
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim()
const texts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every(text)
const within = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && value >= min && value <= max
const whole = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && within(value, min, max)
function pattern(value: unknown) {
  if (!text(value)) return false
  try {
    new RegExp(value)
    return true
  } catch {
    return false
  }
}

// Returns one readable sentence per problem. An empty list means the case can be used.
export function validateCase(data: unknown): string[] {
  const errors: string[] = []
  if (!object(data)) return ['The case file must hold a JSON object.']
  for (const key of ['case_id', 'grading_id', 'true_diagnosis', 'opening_line'])
    if (!text(data[key])) errors.push(`"${key}" must be a non-empty text.`)
  if (!whole(data.time_budget_s, 1, 86400))
    errors.push('"time_budget_s" must be a whole number of seconds above 0.')

  const demographics = data.demographics
  if (!object(demographics)) errors.push('"demographics" is missing.')
  else {
    if (!text(demographics.name))
      errors.push('"demographics.name" must be a non-empty text.')
    if (!whole(demographics.age, 0, 120))
      errors.push('"demographics.age" must be a whole number from 0 to 120.')
    if (demographics.sex !== 'male' && demographics.sex !== 'female')
      errors.push('"demographics.sex" must be "male" or "female".')
  }

  const facts = Array.isArray(data.facts) ? data.facts.filter(object) : []
  if (!Array.isArray(data.facts) || !data.facts.length)
    errors.push('"facts" must list at least one fact.')
  else if (facts.length !== data.facts.length)
    errors.push('Every entry of "facts" must be an object.')
  const ids = new Set<string>()
  const topics = new Map<string, string>()
  const ruleUsers = new Map<string, string>()
  for (const [index, fact] of facts.entries()) {
    const name = text(fact.id)
      ? `Fact "${fact.id}"`
      : `Fact number ${index + 1}`
    if (!text(fact.id)) errors.push(`${name} needs an "id".`)
    else if (ids.has(fact.id))
      errors.push(`The fact id "${fact.id}" is used more than once.`)
    else ids.add(fact.id)
    for (const key of [
      'category',
      'truth',
      'patient_says',
      'cue',
      'specific_cue',
      'debrief_hint',
    ])
      if (!text(fact[key])) errors.push(`${name} needs "${key}".`)
    if (!whole(fact.clinical_weight, 1, 3))
      errors.push(`${name}: "clinical_weight" must be 1, 2 or 3.`)
    if (!whole(fact.difficulty, 1, 4))
      errors.push(`${name}: "difficulty" must be 1, 2, 3 or 4.`)
    if (!['low', 'medium', 'high'].includes(fact.patient_relevance as string))
      errors.push(
        `${name}: "patient_relevance" must be "low", "medium" or "high".`,
      )
    if (typeof fact.red_flag !== 'boolean')
      errors.push(`${name}: "red_flag" must be true or false.`)

    if (!text(fact.topic)) errors.push(`${name} needs a "topic".`)
    else if (reservedTopics.includes(fact.topic))
      errors.push(`${name}: the topic "${fact.topic}" is reserved.`)
    else if (topics.has(fact.topic))
      errors.push(
        `The topic "${fact.topic}" is used by "${topics.get(fact.topic)}" and "${fact.id}". Each topic belongs to one fact.`,
      )
    else topics.set(fact.topic, String(fact.id))

    if (fact.rule !== undefined) {
      if (!rules.some((rule) => rule === fact.rule))
        errors.push(
          `${name}: the rule "${String(fact.rule)}" is not known. Known rules: ${rules.join(', ')}.`,
        )
      else if (ruleUsers.has(fact.rule as string))
        errors.push(
          `The rule "${fact.rule}" is used by "${ruleUsers.get(fact.rule as string)}" and "${fact.id}". A rule belongs to one fact.`,
        )
      else ruleUsers.set(fact.rule as string, String(fact.id))
    }

    if (fact.deflection !== null && !text(fact.deflection))
      errors.push(`${name}: "deflection" must be a text or null.`)
    if (fact.deflection !== null && whole(fact.difficulty, 1, 2))
      errors.push(
        `${name} has a deflection at difficulty ${fact.difficulty}. Only difficulty 3 and 4 facts are guarded.`,
      )
    if (
      whole(fact.difficulty, 3, 4) &&
      text(fact.truth) &&
      /^(?:no|none|never|not|nothing)\b/i.test(fact.truth.trim())
    )
      errors.push(
        `${name} is a "none" answer at difficulty ${fact.difficulty}. A patient has no reason to guard something that is absent.`,
      )

    if (fact.parts !== undefined && !texts(fact.parts))
      errors.push(`${name}: "parts" must list at least one text.`)
    for (const key of [
      'revealed_meaning',
      'complete_wording',
      'guarded_meaning',
      'voice_guidance',
      'frequency_meaning',
    ])
      if (fact[key] !== undefined && !text(fact[key]))
        errors.push(`${name}: "${key}" must be a non-empty text.`)

    const quiz = fact.quiz
    if (
      quiz !== undefined &&
      !(
        object(quiz) &&
        text(quiz.question) &&
        text(quiz.answer) &&
        texts(quiz.wrong) &&
        quiz.wrong.length === 3 &&
        new Set([quiz.answer, ...quiz.wrong].map((t) => t.trim().toLowerCase()))
          .size === 4
      )
    )
      errors.push(
        `${name}: "quiz" needs a "question", an "answer" and three different "wrong" answers.`,
      )

    const cues = fact.cues
    if (!object(cues) || !pattern(cues.direct))
      errors.push(`${name} needs "cues.direct" as a valid pattern.`)
    else
      for (const key of ['specific', 'exclude', 'exclude_unless'])
        if (cues[key] !== undefined && !pattern(cues[key]))
          errors.push(`${name}: "cues.${key}" is not a valid pattern.`)

    const wording = fact.guarded_wording
    const byLevel =
      object(wording) && texts(wording.specific) && texts(wording.other)
    if (wording !== undefined && !texts(wording) && !byLevel)
      errors.push(
        `${name}: "guarded_wording" must be a list of texts, or "specific" and "other" lists.`,
      )

    if (fact.rule === 'smoking_quantity_gate') {
      if (!byLevel)
        errors.push(
          `${name}: the rule "smoking_quantity_gate" needs "guarded_wording" with "specific" and "other" lists.`,
        )
      if (!text(fact.frequency_meaning))
        errors.push(
          `${name}: the rule "smoking_quantity_gate" needs "frequency_meaning".`,
        )
      const restatements = fact.restatements
      for (const kind of restatementKinds) {
        const entry = object(restatements) ? restatements[kind] : undefined
        if (!object(entry) || !texts(entry.say))
          errors.push(
            `${name}: the rule "smoking_quantity_gate" needs "restatements.${kind}.say".`,
          )
        else if (kind !== 'amount_and_duration' && !text(entry.meaning))
          errors.push(`${name}: "restatements.${kind}" needs a "meaning".`)
      }
    }
  }

  for (const fact of facts) {
    const cue = fact.emotional_cue
    if (cue === null) continue
    const name = `Fact "${String(fact.id)}"`
    if (!object(cue) || !text(cue.text) || !text(cue.meaning))
      errors.push(
        `${name}: "emotional_cue" must be null or hold "text", "fires_on" and "meaning".`,
      )
    else if (!ids.has(cue.fires_on as string))
      errors.push(
        `${name}: the emotional cue fires on "${String(cue.fires_on)}", which is not a fact in this case.`,
      )
  }

  const persona = data.persona
  if (!object(persona)) errors.push('"persona" is missing.')
  else {
    for (const key of ['rapport_start', 'rapport_threshold'])
      if (!within(persona[key], 0, 1))
        errors.push(`"persona.${key}" must be a number from 0 to 1.`)
    const opening = persona.opening_facts
    if (!Array.isArray(opening))
      errors.push('"persona.opening_facts" must be a list of fact ids.')
    else
      for (const id of opening)
        if (!ids.has(id))
          errors.push(
            `"persona.opening_facts" names "${String(id)}", which is not a fact in this case.`,
          )
    const triggers = Array.isArray(persona.emotion_triggers)
      ? persona.emotion_triggers
      : []
    for (const trigger of triggers) {
      // A trigger is either a phrase the student says or a fact id.
      const on = object(trigger) ? trigger.on : undefined
      if (text(on) && /^[a-z_]+\.[a-z0-9_]+$/.test(on) && !ids.has(on))
        errors.push(
          `An emotion trigger names "${on}", which is not a fact in this case.`,
        )
    }
    if (persona.address_cue !== undefined && !pattern(persona.address_cue))
      errors.push('"persona.address_cue" is not a valid pattern.')
    const subjects = persona.cue_subjects ?? []
    if (!Array.isArray(subjects))
      errors.push('"persona.cue_subjects" must be a list.')
    else
      for (const subject of subjects) {
        if (!object(subject) || !pattern(subject.words))
          errors.push(
            'Every entry of "persona.cue_subjects" needs "cue" and a valid "words" pattern.',
          )
        else if (
          !facts.some((f) => f.id === subject.cue && f.emotional_cue !== null)
        )
          errors.push(
            `"persona.cue_subjects" names "${String(subject.cue)}", which is not a fact with an emotional cue.`,
          )
      }
    const voice = persona.voice
    if (!object(voice)) errors.push('"persona.voice" is missing.')
    else {
      for (const key of [
        'name',
        'role',
        'speaker',
        'opening_guidance',
        'public_context',
      ])
        if (!text(voice[key]))
          errors.push(`"persona.voice.${key}" must be a non-empty text.`)
      if (
        !Array.isArray(voice.transcription_keywords) ||
        !voice.transcription_keywords.every(text)
      )
        errors.push('"persona.voice.transcription_keywords" must list texts.')
      if (
        voice.short_opening_guidance !== undefined &&
        !text(voice.short_opening_guidance)
      )
        errors.push(
          '"persona.voice.short_opening_guidance" must be a non-empty text.',
        )
    }
  }

  const quick = data.quick
  if (quick !== undefined) {
    if (!object(quick) || !whole(quick.time_budget_s, 1, 86400))
      errors.push('"quick.time_budget_s" must be a whole number above 0.')
    const quickIds = object(quick) ? quick.fact_ids : undefined
    if (!Array.isArray(quickIds) || !quickIds.length)
      errors.push('"quick.fact_ids" must list at least one fact id.')
    else
      for (const id of quickIds)
        if (!ids.has(id))
          errors.push(
            `"quick.fact_ids" names "${String(id)}", which is not a fact in this case.`,
          )
  }
  return errors
}
