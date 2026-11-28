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

export function acknowledgesCue(question: string, clue: Line) {
  if (!attentive.test(question)) return false
  // A brief empathic phrase can stand on its own. When it names a subject,
  // only connect it to the same part of the patient's story.
  if (/\b(job|work|driv(?:e|ing)|licen[cs]e|shift)\b/.test(question))
    return clue.id === 'ice.concern_job'
  if (/\b(father|dad|loss|died|death)\b/.test(question))
    return clue.id === 'fam.father_mi'
  return /sorry|sounds|understand|must (?:be|have)|hard|difficult|hear you|important to you|that.*worr/.test(
    question,
  )
}

const guarded: Record<string, string[]> = {
  'ice.idea': [
    "I've been telling myself it's probably nothing. What do you make of it?",
    "I'd rather hear what you think before I guess.",
  ],
  'ice.expectation': [
    "Well, I'd like you to have a look, see what you make of it.",
    "I suppose I'd like to know where we go from here.",
  ],
}

function nextWording(choices: string[], heard: Line[]) {
  const previousUses = heard.filter((line) =>
    choices.includes(line.text),
  ).length
  return choices[previousUses % choices.length]
}

// Only call after the full smoking history has reached the student.
export function smokingReminder(question: string, heard: Line[]) {
  const duration = /years|how long|since when/.test(question)
  const quantity =
    /(?:how many|how much|number|amount|packs?)\b(?! years)|per day/.test(
      question,
    )
  if (duration && quantity)
    return nextWording(
      [
        'Twenty a day for thirty years.',
        'Thirty years now, twenty cigarettes a day.',
      ],
      heard,
    )
  if (duration)
    return nextWording(['Thirty years now.', "It's been thirty years."], heard)
  if (quantity)
    return nextWording(['Twenty a day.', 'Twenty cigarettes.'], heard)
  if (/daily|every day|each day/.test(question))
    return nextWording(['I smoke every day.', 'Every day, yes.'], heard)
  return nextWording(['Cigarettes, yes.', 'I do smoke.'], heard)
}

export function guardedWording(
  id: string,
  ask: Ask,
  authored: string | null,
  heard: Line[],
) {
  const previous = heard.filter((l) => l.id === id && l.kind === 'deflected')
  if (id === 'soc.smoking') {
    const replies =
      ask === 'specific'
        ? [
            "A number? I'd rather not put a figure on it.",
            "I know you're asking how much. I'm a bit embarrassed to say.",
            'Can we leave the numbers for a minute?',
          ]
        : [
            authored!,
            "Yes, I do smoke. I'd rather leave it at that for now.",
            "I said I smoke. Is it the amount you're asking about?",
          ]
    return nextWording(replies, previous)
  }
  const choices = guarded[id]
  return choices ? choices[previous.length % choices.length] : authored
}

export function conversationalReply(
  question: string,
  isQuestion: boolean,
  last: HistoryTurn | undefined,
  events: { kind: string }[],
  previousReply?: string,
) {
  if (events.some((e) => e.kind === 'empathy')) {
    const cue = last?.decision.lines.find((l) => l.kind === 'clue')
    if (cue?.id === 'ice.concern_job')
      return 'Yes. Being able to go to work matters to me.'
    if (cue?.id === 'fam.father_mi')
      return "Yes. It's hard to talk about my dad."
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
