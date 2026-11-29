import type { Fact, PatientCase } from './case/load'
import type { HistoryTurn, Line } from './index'
import type { Ask } from './match'

export function isBackchannel(text: string) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .replace(/\b(?:i see|all right)\b/g, 'okay')
    .trim()
    .split(' ')
  return words.every((word) =>
    /^(?:[hm]+|uh|um|huh|ok(?:ay)?|right|alright|yeah|yep)$/.test(word),
  )
}

const attentive =
  /\b(sorry|understand|sounds|must (?:be|have)|hard|difficult|hear you|worr(?:ied|ies|ying)|concerned|important to you)\b/

export function acknowledgesCue(
  question: string,
  clue: Line,
  patientCase: PatientCase,
) {
  // Asking whether a feeling exists does not yet acknowledge the feeling.
  const statement = question
    .split(/[.!?;]/)
    .find(
      (part) =>
        attentive.test(part) &&
        !/^\s*(?:are|is|was|were|do|does|did|what|which|why|when|how|have|can|could|would)\b/.test(
          part,
        ),
    )
  if (!statement) return false
  // A brief empathic phrase can stand on its own. When it names a subject,
  // only connect it to the same part of the patient's story.
  for (const subject of patientCase.cueSubjects)
    if (subject.words.test(question)) return clue.id === subject.cue
  return /sorry|sounds|understand|must (?:be|have)|hard|difficult|hear you|important to you|that.*worr/.test(
    question,
  )
}

function nextWording(choices: string[], heard: Line[]) {
  const previousUses = heard.filter((line) =>
    choices.includes(line.text),
  ).length
  return choices[previousUses % choices.length]
}

// Only call after the full smoking history has reached the student.
export function restatement(fact: Fact, question: string, heard: Line[]) {
  const wording = fact.restatements!
  const duration = /years|how long|since when/.test(question)
  const quantity =
    /(?:how many|how much|number|amount|packs?)\b(?! years)|per day/.test(
      question,
    )
  const choices =
    duration && quantity
      ? wording.amount_and_duration
      : duration
        ? wording.duration
        : quantity
          ? wording.amount
          : /daily|every day|each day/.test(question)
            ? wording.daily
            : wording.plain
  return nextWording(choices.say, heard)
}

export function guardedWording(fact: Fact, ask: Ask, heard: Line[]) {
  const previous = heard.filter(
    (l) => l.id === fact.id && l.kind === 'deflected',
  )
  const wording = fact.guarded_wording
  if (!wording) return fact.deflection
  // One list rotates with every deflection. Lists by question level rotate separately.
  if (Array.isArray(wording)) return wording[previous.length % wording.length]
  return nextWording(
    ask === 'specific' ? wording.specific : wording.other,
    previous,
  )
}

export function conversationalReply(
  patientCase: PatientCase,
  question: string,
  isQuestion: boolean,
  last: HistoryTurn | undefined,
  events: { kind: string }[],
  previousReply?: string,
) {
  if (events.some((e) => e.kind === 'empathy')) {
    const cue = last?.decision.lines.find((l) => l.kind === 'clue')
    const reply =
      cue && patientCase.byId.get(cue.id)?.emotional_cue?.acknowledged_reply
    if (reply) return reply
  }
  if (isQuestion) {
    return previousReply === "I don't know the answer to that one."
      ? "I couldn't tell you, I'm afraid."
      : "I don't know the answer to that one."
  }
  if (/\b(?:thank(?:s| you)|goodbye|bye|take care)\b/.test(question))
    return "You're welcome. Thanks for hearing me out."
  if (/\b(?:hi|hey|hello|good (?:morning|afternoon|evening))\b/.test(question))
    return 'Hello, doctor.'
  if (events.some((e) => e.kind === 'confidentiality'))
    return "I'm glad to hear that."
  if (events.some((e) => e.kind === 'permission')) return 'Go ahead.'
  if (attentive.test(question)) return 'I appreciate you saying that.'
  return "I'm listening."
}
