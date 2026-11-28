import type { evaluate } from '../scoring'
import type { SkillId } from '../student/model'
import type { QuizView } from '../scoring/quiz'

export type InputTranscript = {
  status: 'pending' | 'completed' | 'failed'
  text?: string
}
export type Mode = 'voice' | 'text'
export type Length = 'quick' | 'full'
export type DecisionQuestionSource = 'realtime_audio' | 'speech_transcript'

// A caption without a letter or digit, such as "..." from a breath, carries no words.
export function hasWords(text?: string | null) {
  return /[\p{L}\p{N}]/u.test(text ?? '')
}

export function transcriptWords(text: string): string {
  return (
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/’/g, "'")
      .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu)
      ?.filter((word) => !['uh', 'um', 'erm'].includes(word))
      .join(' ') ?? ''
  )
}

export type Emotion = 'neutral' | 'guarded' | 'concerned' | 'relieved'
export type Grade = ReturnType<typeof evaluate>
export type VisibleTurn = {
  id: string
  input: 'opening' | 'typed' | 'voice'
  question: string
  inputTranscript?: InputTranscript
  decisionQuestionSource?: DecisionQuestionSource
  text: string
  emotion: Emotion
  createdAt: number
  deliveredAt: number | null
  status:
    | 'pending'
    | 'delivered'
    | 'interrupted'
    | 'unanswered'
    | 'no_speech'
    | 'playback_unconfirmed'
    | 'mismatch'
    | 'unverified'
    | 'listening'
}
export type Snapshot = {
  id: string
  caseId: string
  // Identity details disclosed during the interview, used for the name plate and the transcript speaker labels.
  patient: { name: string | null; age: number | null }
  mode: Mode
  length?: Length
  startedAt: number
  endedAt: number | null
  turns: VisibleTurn[]
  voiceError: string | null
  report: Grade | null
  // While the interview runs: questions asked and skills already worked on,
  // for the coach hint. Never names a fact.
  coach?: { questions: number; practised: SkillId[] }
  // The optional quiz after the interview. Present once the interview has ended.
  quiz?: QuizView
}

export function playbackNote(
  status: VisibleTurn['status'],
): string | undefined {
  const notes: Partial<Record<VisibleTurn['status'], string>> = {
    unanswered: 'No completed patient reply',
    interrupted: 'Patient reply interrupted',
    playback_unconfirmed: 'Playback completion unconfirmed',
    mismatch: 'Audio wording differed from the approved response',
    unverified: 'Audio played without a transcript to verify',
  }
  return notes[status]
}
