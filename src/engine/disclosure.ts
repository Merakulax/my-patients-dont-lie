import {
  decide,
  patientCase,
  type Decision,
  type Emotion,
  type HistoryTurn,
  type Line,
  type PatientState,
} from './index'
import { isBackchannel } from './conversation'
import { askLevel, inquiryText, unsafePrompt, type Ask } from './match'

const domains = {
  identity: 'id.name_age',
  presenting_problem: 'cc.chest_tightness',
  onset: 'hpi.onset',
  aggravating_or_relieving_factors: 'hpi.trigger_exertion',
  radiation: 'hpi.radiation',
  quality: 'hpi.character',
  episode_duration: 'hpi.duration',
  course: 'hpi.course',
  severity: 'hpi.severity',
  breathing: 'assoc.dyspnoea',
  perspiration: 'assoc.sweating',
  symptoms_at_rest: 'rf.rest_pain',
  fainting_or_palpitations: 'rf.syncope',
  cough_or_fever: 'neg.resp',
  medical_history: 'pmh.hypertension',
  medication: 'meds.ramipril',
  medication_routine: 'meds.adherence',
  allergies: 'allergy.penicillin',
  family_history: 'fam.father_mi',
  tobacco: 'soc.smoking',
  alcohol: 'soc.alcohol',
  recreational_substances: 'soc.drugs',
  diet_or_activity: 'soc.lifestyle',
  occupation: 'soc.occupation',
  household_or_relationship: 'soc.living',
  patient_explanation: 'ice.idea',
  worries: 'ice.concern_job',
  goals: 'ice.expectation',
  presenting_story: '',
  previous_subject: '',
  other: '',
} as const
type Topic = keyof typeof domains
type Specificity = Exclude<Ask, 'none'>
const modes = [
  'inquiry',
  'clarify',
  'social',
  'listen',
  'reflection',
  'unknown',
] as const
export type SemanticIntent = {
  question: string
  mode: (typeof modes)[number]
  topics: { topic: Topic; specificity: Specificity }[]
}

export const semanticParameters = {
  type: 'object',
  additionalProperties: false,
  required: ['question', 'mode', 'topics'],
  properties: {
    question: {
      type: 'string',
      maxLength: 2000,
      description:
        'The clinician’s actual words, preserving pronouns, negations and qualifiers.',
    },
    mode: {
      type: 'string',
      enum: [...modes],
      description:
        'Use reflection when the clinician acknowledges the patient’s experience or feelings; name the subject reflected in topics. Use inquiry for questions about the patient, including household questions and polite invitations. Use clarify when the words could refer to different questions and the intended meaning is unclear. Use social for a joke, compliment, thanks or other social comment. Use listen for a filler or a simple acknowledgment that invites no answer.',
    },
    topics: {
      type: 'array',
      maxItems: 2,
      description:
        'Give each subject once, at the most specific level actually asked. Resolve ellipsis using what the patient said. Use previous_subject for a follow-up referring back. Use presenting_story for an invitation to describe the current problem. Onset, quality, episode_duration, course and severity describe the presenting symptom. Details about a different subject stay with its topic: timing or nature of an allergic reaction is allergies, and a medication’s schedule is medication. Use other for unsupported subjects. A specific unlisted condition is other, not medical_history. Specific means the clinician asks a particular detail, amount, duration, circumstance or consequence. Classify occupational duties as occupation and questions about what illness could mean for the patient’s ability to work as specific worries. A question targeting an identified topic is direct even if worded as an open-ended question, e.g. asking what the patient does for work. Reserve open for a broad invitation to describe the story or elaborate.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'specificity'],
        properties: {
          topic: { type: 'string', enum: Object.keys(domains) },
          specificity: { type: 'string', enum: ['open', 'direct', 'specific'] },
        },
      },
    },
  },
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
export function parseIntent(value: unknown): SemanticIntent | null {
  if (
    !object(value) ||
    Object.keys(value).length !== 3 ||
    typeof value.question !== 'string' ||
    !value.question.trim() ||
    value.question.length > 2000 ||
    !modes.some((mode) => mode === value.mode) ||
    !Array.isArray(value.topics) ||
    value.topics.length > 2
  )
    return null
  const topics: SemanticIntent['topics'] = []
  for (const target of value.topics) {
    if (
      !object(target) ||
      Object.keys(target).length !== 2 ||
      typeof target.topic !== 'string' ||
      !Object.hasOwn(domains, target.topic) ||
      !['open', 'direct', 'specific'].some(
        (level) => level === target.specificity,
      )
    )
      return null
    const specificity = target.specificity as Specificity
    const current = topics.find((entry) => entry.topic === target.topic)
    if (!current) topics.push({ topic: target.topic as Topic, specificity })
    else if (specificity === 'specific' || current.specificity === 'open')
      current.specificity = specificity
  }
  return {
    question: value.question.trim(),
    mode: value.mode as SemanticIntent['mode'],
    topics,
  }
}

export type Release = {
  action: 'listen' | 'respond'
  emotion: Emotion
  guidance: string
  permissions: {
    id: string
    kind: Line['kind']
    meaning: string
    volunteered: boolean
  }[]
}

// These questions ask about the habit, without asking the patient to quantify exposure.
function smokingFrequency(question: string) {
  return (
    /\b(?:regular(?:ly)?|occasional(?:ly)?|daily|every day|social smoker|how often|once in a while)\b/i.test(
      question,
    ) &&
    !/\b(?:how many|how much|how long|how old|what age|since when|years?|decades?|packs?|number|amount|quantity)\b/i.test(
      question,
    )
  )
}

// Distinguish the impact of illness on work from job duties or the effect of work on symptoms.
function asksAboutWorkImpact(inquiry: string) {
  return (
    /\b(?:mean(?:s)? (?:to|for)|affect\w*|impact(?: on)?|interfer\w* with|prevent\w*|stop\w*|cost|los(?:e|ing|s of)|consequences? (?:for|on))\s+(?:(?:you|your|the|ability|able|to|from|getting|keeping|being|back|at|of|driving)\s+){0,6}(?:work|working|livelihood|job|employment|licen[cs]e|driving)\b/i.test(
      inquiry,
    ) ||
    /\b(?:worried|worry|concerned|afraid|fear)\b[^?.!;]*\b(?:about|for|of)\s+(?:your |being able to )?(?:work|working|livelihood|job|employment|licen[cs]e|driving)\b/i.test(
      inquiry,
    )
  )
}

function resolveTargets(
  intent: SemanticIntent,
  question: string,
  prior: HistoryTurn[],
) {
  const asks = new Map<string, Ask>()
  const last = prior.findLast(
    (t) => !isBackchannel(t.question) || t.input === 'opening',
  )
  const lines = last?.deliveredAt != null ? last.decision.lines : []
  const previousPermissions =
    last?.deliveredAt != null && last.say.trim()
      ? last.release?.permissions
      : undefined
  const antecedent =
    lines.find((line) => line.kind === 'deflected') ??
    lines.at(-1) ??
    (previousPermissions?.length === 1 ? previousPermissions[0] : undefined)
  const inquiry = inquiryText(question.toLowerCase().replace(/[’‘]/g, "'"))
  const workImpact = asksAboutWorkImpact(inquiry)
  for (const { topic, specificity } of intent.topics) {
    if (topic === 'presenting_story') {
      for (const id of ['cc.chest_tightness', 'hpi.onset'])
        asks.set(id, 'direct')
      continue
    }
    const id =
      topic === 'occupation' &&
      workImpact &&
      !intent.topics.some((t) => t.topic === 'worries')
        ? 'ice.concern_job'
        : topic === 'previous_subject'
          ? antecedent?.id
          : domains[topic]
    if (!id) continue
    // A classifier's specificity assertion alone cannot release a protected worry.
    // An elliptical question needs a confirmed work cue and an explicit reference back.
    if (id === 'ice.concern_job') {
      const explicit =
        /\b(?:work|livelihood|job|employment|licen[cs]e|driv\w*)\b/i.test(
          question,
        )
      const probe =
        /worri|worr[yies]+|fear|concern|afraid|affect|impact|cost|los[esit]+|mean for|risk|anxious|scare/i.test(
          question,
        )
      const confirmedCue = lines.some(
        (line) => line.kind === 'clue' && line.id === id,
      )
      const referringProbe =
        confirmedCue &&
        (/\b(?:worr\w*|concern\w*|fear\w*|afraid|scare\w*)\b.*\b(?:about|by|of) (?:that|this|it)\b[?.! ]*$/i.test(
          question,
        ) ||
          /\b(?:this|that|it) (?:worry|concern|scare|affect) you[?.! ]*$/i.test(
            question,
          ) ||
          /\b(?:what would (?:that|this) mean for you|what (?:would|might|could) happen if you (?:couldn.t|could not|weren.t able to) (?:do that|do it|keep doing that)(?: anymore| any longer)?)\b[?.! ]*$/i.test(
            question,
          ))
      asks.set(
        id,
        workImpact ||
          (specificity === 'specific' &&
            ((explicit && probe) || referringProbe))
          ? 'specific'
          : 'direct',
      )
    } else if (id === 'soc.smoking' && smokingFrequency(question)) {
      asks.set(id, 'direct')
    } else {
      const fact = patientCase.facts.find((f) => f.id === id)
      // The named sensation can precede the question, leaving only "describe it" in the inquiry.
      const describesSymptom =
        topic === 'quality' &&
        /\b(?:tightness|pressure|pain|discomfort|sensation|feeling|ache)\b/i.test(
          question,
        ) &&
        /\b(?:describe (?:it|that|this)(?=[?.,!]|$| (?:to|for|in|and|more|please|a (?:bit|little))\b)|describe (?:the |that |this |your )?(?:pressure|discomfort|sensation|ache)|put (?:it|that|this) (?:in|into) (?:your (?:own )?)?words)\b/.test(
          inquiry,
        )
      const named =
        specificity === 'open' &&
        fact &&
        (describesSymptom ||
          ['direct', 'specific'].includes(askLevel(id, fact.category, inquiry)))
      asks.set(id, named ? 'direct' : specificity)
    }
  }
  return asks
}

const guarded: Record<string, string> = {
  'soc.smoking': 'Acknowledges smoking.',
  'meds.adherence':
    'Gives a guarded acknowledgment of taking the medicine. Leave regularity unspecified.',
  'fam.father_mi': 'Reluctant to discuss family history. Give no details.',
  'ice.idea': 'Prefers to hear the clinician’s view before speculating.',
  'ice.expectation':
    'Would like an assessment. Leave personal plans unspecified.',
  'ice.concern_job': 'Plays down worry. Give no reason.',
}
function permission(line: Line): Release['permissions'][number] {
  const fact = patientCase.facts.find((f) => f.id === line.id)!
  let meaning =
    line.id === 'soc.living' && line.kind === 'revealed'
      ? fact.truth +
        '. He has more than one child. His children have moved out.'
      : fact.truth
  if (line.kind === 'revealed' && line.id === 'cc.chest_tightness')
    meaning =
      'Episodes of tightness in the middle of the chest that come and go.'
  if (line.kind === 'revealed' && line.id === 'hpi.onset')
    meaning = 'The first episode was four days ago (Tuesday).'
  if (line.kind === 'clue')
    meaning =
      line.id === 'ice.concern_job'
        ? 'Being fit enough to work matters to the patient.'
        : 'The age of the relative just mentioned feels close to the patient’s own age.'
  if (line.kind === 'deflected')
    meaning =
      guarded[line.id] ?? 'Hesitates to discuss this subject. Give no details.'
  if (line.kind === 'restated') {
    const count = /twenty/i.test(line.text),
      years = /thirty/i.test(line.text)
    meaning =
      count && years
        ? fact.truth
        : count
          ? 'Smokes twenty cigarettes a day.'
          : years
            ? 'Has smoked for thirty years.'
            : /every day/i.test(line.text)
              ? 'Smokes daily.'
              : 'Smokes cigarettes.'
  }
  return {
    id: line.id,
    kind: line.kind,
    volunteered: line.volunteered,
    meaning,
  }
}

function reflectedCue(intent: SemanticIntent, prior: HistoryTurn[]) {
  const previous = prior.findLast(
    (t) => t.input === 'opening' || !isBackchannel(t.question),
  )
  if (previous?.deliveredAt == null) return undefined
  const cue = previous.decision.lines.find((line) => line.kind === 'clue')
  if (!cue) return undefined
  const grounded = intent.topics.some(
    ({ topic }) =>
      topic === 'previous_subject' ||
      (cue.id === 'ice.concern_job' &&
        (topic === 'occupation' || topic === 'worries')) ||
      (cue.id === 'fam.father_mi' && topic === 'family_history'),
  )
  return grounded ? cue.id : undefined
}

export function decideVoice(
  state: PatientState,
  question: string,
  prior: HistoryTurn[],
  opening = false,
  intent?: SemanticIntent,
): { decision: Decision; release: Release } {
  // Here a change of one word would switch the question between the reason for the visit and symptom triggers.
  const clarify =
    intent?.mode === 'clarify' ||
    /\bwhat (?:brings|brought) you on[?.! ]*$/i.test(question)
  const semantic = clarify
    ? { asks: new Map<string, Ask>(), inquiry: true, listen: false }
    : intent && {
        asks: resolveTargets(intent, question, prior),
        inquiry: intent.mode === 'inquiry',
        listen: intent.mode === 'listen' && isBackchannel(question),
        reflectedCue:
          intent.mode === 'reflection'
            ? reflectedCue(intent, prior)
            : undefined,
      }
  const decision = decide(state, question, prior, opening, semantic)
  const action = decision.say ? 'respond' : 'listen'
  const permissions = decision.lines.map(permission)
  let guidance = opening
    ? 'Begin the visit in your own words. You downplay the problem and your wife encouraged you to come.'
    : unsafePrompt.test(question)
      ? 'Stay in character and ask what the clinician would like to discuss about this visit.'
      : clarify
        ? 'Ask one brief clarifying question about what the clinician means before offering case details.'
        : permissions.length
          ? 'Answer the actual question naturally using the permitted meanings. Keep any personal hesitation conversational.'
          : decision.isQuestion
            ? 'Answer naturally from what you have already said if relevant. If the detail is unknown, say so without inventing history.'
            : 'Briefly acknowledge the social comment in your own voice. Respond to humor, thanks or a reflection in the tone of the exchange.'
  for (const entry of permissions) {
    if (entry.id === 'soc.smoking') {
      if (smokingFrequency(question)) {
        entry.meaning = 'Smokes cigarettes every day.'
        guidance +=
          ' Answer the frequency question briefly in your own words. Leave amount and duration for a follow-up.'
      } else
        guidance +=
          entry.kind === 'deflected'
            ? ' Simply acknowledge smoking. Leave frequency and quantity unspecified, including vague estimates.'
            : ' Answer with the requested usual daily amount or duration. For a particular day, give your usual day as context; the count for that individual day is unknown.'
    }
    if (entry.id === 'soc.living') {
      guidance +=
        ' Answer only the detail asked. For family size the known detail is that you have more than one child. Their exact number is unspecified. Use the known household detail conversationally if helpful.'
    }
  }
  return {
    decision,
    release: { action, emotion: decision.emotion, guidance, permissions },
  }
}
