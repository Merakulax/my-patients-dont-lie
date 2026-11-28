import type { Emotion } from '../../shared/session'
import type { SkillId } from '../../student/model'

export type CaseLength = { minutes: number; findings: number }
export type CaseChoice = (typeof CASES)[number] & { length: CaseLength }

// Students see a face and a conversational manner before learning the history.
export const CASES = [
  {
    caseId: 'gp-001',
    manner: 'Matter of fact',
    note: 'Answers what you ask',
    portraitDir: '/patient',
  },
  {
    caseId: 'gp-002',
    manner: 'Starts with a story',
    note: 'Recalls the little details',
    portraitDir: '/patient/02',
  },
  {
    caseId: 'gp-003',
    manner: 'Chooses words carefully',
    note: 'Makes fine distinctions',
    portraitDir: '/patient/03',
  },
  {
    caseId: 'gp-004',
    manner: 'Keeps a timeline',
    note: 'Brings notes from home',
    portraitDir: '/patient/04',
  },
]

export function casePortrait(caseId: string | undefined, emotion: Emotion) {
  const dir = CASES.find((c) => c.caseId === caseId)?.portraitDir ?? '/patient'
  return `${dir}/${emotion}.webp`
}

export function lengthLine({ minutes, findings }: CaseLength) {
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} · ${findings} findings to uncover`
}

// A lesson is a patient at a length. Challenge 1 is easy, 3 is hard.
// It carries only what a student may see before the interview: no name,
// no diagnosis, no personality.
export type Lesson = {
  lessonId: string
  caseId: string
  room: string
  length: 'quick' | 'full'
  challenge: 1 | 2 | 3
  focus: SkillId[] // the two skills this lesson trains most
}

// Order matters: ties in recommend() go to the earlier entry.
export const LESSONS: Lesson[] = [
  {
    lessonId: 'gp-002-full',
    caseId: 'gp-002',
    room: 'Room 2',
    length: 'full',
    challenge: 1,
    focus: ['complaint', 'perspective'],
  },
  {
    lessonId: 'gp-004-full',
    caseId: 'gp-004',
    room: 'Room 4',
    length: 'full',
    challenge: 1,
    focus: ['complaint', 'structure'],
  },
  {
    lessonId: 'gp-003-full',
    caseId: 'gp-003',
    room: 'Room 3',
    length: 'full',
    challenge: 2,
    focus: ['red_flags', 'perspective'],
  },
  {
    lessonId: 'gp-001-quick',
    caseId: 'gp-001',
    room: 'Room 1 · short visit',
    length: 'quick',
    challenge: 2,
    focus: ['red_flags', 'rapport'],
  },
  {
    lessonId: 'gp-001-full',
    caseId: 'gp-001',
    room: 'Room 1',
    length: 'full',
    challenge: 3,
    focus: ['background', 'rapport'],
  },
]

export function difficultyName(challenge: 1 | 2 | 3) {
  return ['Easy', 'Medium', 'Hard'][challenge - 1]
}
