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
export type Lesson = Omit<CaseChoice, 'length'> & {
  lessonId: string
  length: 'quick' | 'full'
  challenge: 1 | 2 | 3
  focus: SkillId[] // the skills this lesson trains most
}

export const LESSONS: Lesson[] = [
  {
    ...CASES[0],
    lessonId: 'berger-quick',
    length: 'quick',
    challenge: 1,
    focus: ['complaint', 'red_flags'],
  },
  {
    ...CASES[0],
    lessonId: 'berger-full',
    length: 'full',
    challenge: 2,
    focus: ['red_flags', 'perspective'],
  },
]
