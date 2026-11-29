// How the patient opens the visit (Turn 0).
// "short" (default): a hello and the complaint in two short sentences, with
// the case's opening line as a tone example and the starting emotion from the persona.
// "classic": the earlier opening, kept so the team can compare. Set PATIENT_OPENING=classic.
import type { PatientCase } from './case/load'
import type { Emotion } from './index'

export type OpeningStyle = 'short' | 'classic'

export const openingStyle = (): OpeningStyle =>
  process.env.PATIENT_OPENING === 'classic' ? 'classic' : 'short'

const LENGTH =
  'Keep this opening to two short sentences, under 25 words in total. Start the way a patient does when the clinician looks up: a quick hello if it fits, then the trouble you came with in plain words. Let your mood show in how you say it instead of describing it. Mention only the complaint you came with, then stop and let the clinician speak.'

export function openingGuidance(
  patientCase: PatientCase,
  style: OpeningStyle = openingStyle(),
) {
  const voice = patientCase.persona.voice
  if (style === 'classic') return voice.opening_guidance
  return [
    voice.short_opening_guidance ?? voice.opening_guidance,
    LENGTH,
    `Tone example, in your own words: "${patientCase.opening_line}"`,
  ].join(' ')
}

// emotion_start uses descriptive words; the stage only knows four expressions.
const fromStart: Record<string, Emotion> = {
  neutral: 'neutral',
  guarded: 'guarded',
  concerned: 'concerned',
  relieved: 'relieved',
  anxious: 'guarded',
  uneasy: 'neutral',
  worried: 'concerned',
  calm: 'neutral',
}

export function openingEmotion(
  patientCase: PatientCase,
  style: OpeningStyle = openingStyle(),
): Emotion {
  if (style === 'classic') return 'guarded'
  return fromStart[patientCase.persona.emotion_start?.emotion] ?? 'neutral'
}
