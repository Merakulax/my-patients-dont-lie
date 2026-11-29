import { attentive, deliveredExpression, replyExpression } from './expression'
import {
  decide,
  loadCase,
  type Decision,
  type Emotion,
  type HistoryTurn,
  type Line,
  type PatientCase,
  type PatientState,
} from './index'
import { isBackchannel } from './conversation'
import { openingGuidance } from './opening'
import { askLevel, inquiryText, unsafePrompt, type Ask } from './match'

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
  topics: { topic: string; specificity: Specificity }[]
}

// Example questions that show which topics a case files sleep, nights and medical history under.
const nightQuestions = [
  'does it wake you up at night?',
  'how are you sleeping?',
]
const historyQuestions = [
  'do you have a medical history?',
  'any other medical conditions?',
]
function topicsFor(patientCase: PatientCase, questions: string[]) {
  return patientCase.facts
    .filter((fact) =>
      questions.some((q) =>
        ['direct', 'specific'].includes(askLevel(patientCase, fact, q)),
      ),
    )
    .map((fact) => fact.topic)
}
const orOther = (topics: string[]) =>
  topics.length ? topics.join(' or ') : 'other'

// The classifier may name the topic of any fact in the case, plus the reserved names.
// Topic names alone can hide what a question is about: "sleep" does not read as
// night_cough. The case's own cues name the topics for those subjects.
export const semanticParameters = (patientCase: PatientCase = loadCase()) => ({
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
        'Give each subject once, at the most specific level actually asked. Resolve ellipsis using what the patient said. Use previous_subject for a follow-up referring back. Use presenting_story for an invitation to describe the current problem. Onset, quality, episode_duration, course and severity describe the presenting symptom. Details about a different subject stay with its topic: timing or nature of an allergic reaction is allergies, and a medication’s schedule is medication. Use other for unsupported subjects. A specific unlisted condition is other. ' +
        `Questions about sleep, the night or being woken up are ${orOther(topicsFor(patientCase, nightQuestions))}. ` +
        `A general question about medical history, past illnesses or other conditions is ${orOther(topicsFor(patientCase, historyQuestions))}. ` +
        'Specific means the clinician asks a particular detail, amount, duration, circumstance or consequence. Classify occupational duties as occupation and questions about what illness could mean for the patient’s ability to work as specific worries. A question targeting an identified topic is direct even if worded as an open-ended question, e.g. asking what the patient does for work. Reserve open for a broad invitation to describe the story or elaborate.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'specificity'],
        properties: {
          topic: { type: 'string', enum: [...patientCase.topicNames] },
          specificity: { type: 'string', enum: ['open', 'direct', 'specific'] },
        },
      },
    },
  },
})

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
export function parseIntent(
  value: unknown,
  patientCase: PatientCase = loadCase(),
): SemanticIntent | null {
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
      !patientCase.topicNames.includes(target.topic) ||
      !['open', 'direct', 'specific'].some(
        (level) => level === target.specificity,
      )
    )
      return null
    const specificity = target.specificity as Specificity
    const current = topics.find((entry) => entry.topic === target.topic)
    if (!current) topics.push({ topic: target.topic, specificity })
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
  patientCase: PatientCase,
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
  // The protected worry and the everyday subject its cue is attached to, such as the job itself.
  const concern = patientCase.ruleFact('protected_work_concern')
  const concernSubject =
    concern?.emotional_cue &&
    patientCase.byId.get(concern.emotional_cue.fires_on)?.topic
  for (const { topic, specificity } of intent.topics) {
    if (topic === 'presenting_story') {
      for (const id of patientCase.persona.opening_facts) asks.set(id, 'direct')
      continue
    }
    const id =
      concern &&
      topic === concernSubject &&
      workImpact &&
      !intent.topics.some((t) => t.topic === concern.topic)
        ? concern.id
        : topic === 'previous_subject'
          ? antecedent?.id
          : patientCase.topics.get(topic)
    if (!id) continue
    const fact = patientCase.byId.get(id)
    // A classifier's specificity assertion alone cannot release a protected worry.
    // An elliptical question needs a confirmed work cue and an explicit reference back.
    if (fact?.rule === 'protected_work_concern') {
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
    } else if (
      fact?.rule === 'smoking_quantity_gate' &&
      smokingFrequency(question)
    ) {
      asks.set(id, 'direct')
    } else {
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
          ['direct', 'specific'].includes(askLevel(patientCase, fact, inquiry)))
      asks.set(id, named ? 'direct' : specificity)
    }
  }
  // The classifier can miss a subject that the case's own cues name, such as
  // sleep for a night cough. For the part it calls other (or when it names no
  // subject), the case cues of typed questions name the fact. A cue hit counts
  // as a direct question only: a specific ask, a follow-up on the last answer
  // and the gates on protected worries and smoking amounts stay with the
  // classifier's own topics above.
  if (
    intent.mode === 'inquiry' &&
    (intent.topics.length === 0 ||
      intent.topics.some(({ topic }) => topic === 'other'))
  ) {
    for (const fact of patientCase.facts) {
      if (asks.has(fact.id)) continue
      if (targeted(askLevel(patientCase, fact, inquiry)))
        asks.set(fact.id, 'direct')
    }
  }
  return asks
}
const targeted = (ask: Ask) => ask === 'direct' || ask === 'specific'

function permission(
  patientCase: PatientCase,
  line: Line,
): Release['permissions'][number] {
  const fact = patientCase.byId.get(line.id)!
  let meaning =
    line.kind === 'revealed'
      ? (fact.revealed_meaning ?? fact.truth)
      : fact.truth
  if (line.kind === 'clue' && fact.emotional_cue)
    meaning = fact.emotional_cue.meaning
  if (line.kind === 'deflected')
    meaning =
      fact.guarded_meaning ??
      'Hesitates to discuss this subject. Give no details.'
  if (line.kind === 'restated' && fact.restatements) {
    const said = Object.values(fact.restatements).find((entry) =>
      entry.say.includes(line.text),
    )
    // Restating both the amount and the duration is the whole fact.
    meaning = (said ?? fact.restatements.plain).meaning ?? fact.truth
  }
  return {
    id: line.id,
    kind: line.kind,
    volunteered: line.volunteered,
    meaning,
  }
}

function reflectedCue(
  patientCase: PatientCase,
  intent: SemanticIntent,
  prior: HistoryTurn[],
) {
  const previous = prior.findLast(
    (t) => t.input === 'opening' || !isBackchannel(t.question),
  )
  if (previous?.deliveredAt == null) return undefined
  const cue = previous.decision.lines.find((line) => line.kind === 'clue')
  if (!cue) return undefined
  // A reflection is about the cue when it names the cue's own topic or the subject that raised it.
  const fact = patientCase.byId.get(cue.id)
  const raisedBy =
    fact?.emotional_cue && patientCase.byId.get(fact.emotional_cue.fires_on)
  const grounded = intent.topics.some(
    ({ topic }) =>
      topic === 'previous_subject' ||
      topic === fact?.topic ||
      topic === raisedBy?.topic,
  )
  return grounded ? cue.id : undefined
}

// Said aloud, a reference to "what I've said so far" or "my story" breaks character.
export const UNKNOWN_DETAIL_GUIDANCE =
  'If it relates to something you already told the clinician, answer from that. Otherwise nobody has ever told you about such a problem: reply as a real patient would, briefly and in everyday words, for example "No, not that I know of." Add no new details.'

// The question names a fact the patient is not ready to share. A denial would contradict the case.
export const HELD_BACK_GUIDANCE =
  'You are not ready to talk about this yet. Neither confirm nor deny it and add no details. Reply briefly and a little evasively in everyday words, for example "Hm, I\'m not sure. Why do you ask?"'

export function decideVoice(
  state: PatientState,
  question: string,
  prior: HistoryTurn[],
  opening = false,
  intent?: SemanticIntent,
): { decision: Decision; release: Release } {
  const patientCase = loadCase(state.caseId)
  // Here a change of one word would switch the question between the reason for the visit and symptom triggers.
  const clarify =
    intent?.mode === 'clarify' ||
    /\bwhat (?:brings|brought) you on[?.! ]*$/i.test(question)
  const semantic = clarify
    ? { asks: new Map<string, Ask>(), inquiry: true, listen: false }
    : intent && {
        asks: resolveTargets(patientCase, intent, question, prior),
        inquiry: intent.mode === 'inquiry',
        listen: intent.mode === 'listen' && isBackchannel(question),
        reflectedCue:
          intent.mode === 'reflection'
            ? reflectedCue(patientCase, intent, prior)
            : undefined,
      }
  const decision = decide(state, question, prior, opening, semantic)
  const previous = prior.reduce(
    (expression, turn) => deliveredExpression(expression, turn, patientCase),
    attentive,
  )
  const disposition = decision.say
    ? replyExpression(previous, patientCase, question, decision)
    : previous
  const action = decision.say ? 'respond' : 'listen'
  const permissions = decision.lines.map((line) =>
    permission(patientCase, line),
  )
  let guidance = opening
    ? openingGuidance(patientCase)
    : unsafePrompt.test(question)
      ? 'Stay in character and ask what the clinician would like to discuss about this visit.'
      : clarify
        ? 'Ask one brief clarifying question about what the clinician means before offering case details.'
        : permissions.length
          ? 'Answer the actual question naturally using the permitted meanings. Keep any personal hesitation conversational.'
          : decision.isQuestion
            ? decision.matches.some((match) => targeted(match.ask))
              ? HELD_BACK_GUIDANCE
              : UNKNOWN_DETAIL_GUIDANCE
            : 'Briefly acknowledge the social comment in your own voice. Respond to humor, thanks or a reflection in the tone of the exchange.'
  for (const entry of permissions) {
    const fact = patientCase.byId.get(entry.id)!
    if (fact.rule === 'smoking_quantity_gate') {
      if (smokingFrequency(question)) {
        entry.meaning = fact.frequency_meaning!
        guidance +=
          ' Answer the frequency question briefly in your own words. Leave amount and duration for a follow-up.'
      } else
        guidance +=
          entry.kind === 'deflected'
            ? ' Simply acknowledge smoking. Leave frequency and quantity unspecified, including vague estimates.'
            : ' Answer with the requested usual daily amount or duration. For a particular day, give your usual day as context; the count for that individual day is unknown.'
    }
    if (fact.voice_guidance) guidance += ' ' + fact.voice_guidance
  }
  return {
    decision,
    release: { action, emotion: disposition.emotion, guidance, permissions },
  }
}
