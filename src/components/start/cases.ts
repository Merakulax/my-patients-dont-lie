import type { Emotion } from '../../shared/session'
import type { SkillId } from '../../student/model'

export type CaseLength = { minutes: number; findings: number }
// The short visit exists only for cases that define one.
export type CaseChoice = (typeof CASES)[number] & {
  length: CaseLength
  quick?: CaseLength
}

// Only what a student may see before the interview: a face and a room.
export const CASES = [
  { caseId: 'gp-001', portraitDir: '/patient' },
  { caseId: 'gp-002', portraitDir: '/patient/02' },
  { caseId: 'gp-003', portraitDir: '/patient/03' },
  { caseId: 'gp-004', portraitDir: '/patient/04' },
]

export function casePortrait(caseId: string | undefined, emotion: Emotion) {
  const dir = CASES.find((c) => c.caseId === caseId)?.portraitDir ?? '/patient'
  return `${dir}/${emotion}.webp`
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
  return ['Easy', 'Moderate', 'Hard'][challenge - 1]
}

// A lesson the start screen can offer: its case is available and, for a
// short visit, the case has one.
export type LessonChoice = Lesson & {
  portrait: string
  minutes: number
  findings: number
}

export function lessonChoices(cases: CaseChoice[]): LessonChoice[] {
  const offered = LESSONS.flatMap((lesson) => {
    const c = cases.find((x) => x.caseId === lesson.caseId)
    const length = lesson.length === 'quick' ? c?.quick : c?.length
    if (!c || !length) return []
    return [{ ...lesson, portrait: c.portraitDir + '/neutral.webp', ...length }]
  })
  if (offered.length) return offered
  // A custom case directory may hold a case without a lesson.
  return cases.slice(0, 1).map((c) => ({
    lessonId: `${c.caseId}-full`,
    caseId: c.caseId,
    room: 'Room 1',
    length: 'full' as const,
    challenge: 2 as const,
    focus: ['complaint', 'background'] as SkillId[],
    portrait: c.portraitDir + '/neutral.webp',
    ...c.length,
  }))
}

// "Moderate · 5 min"
export function lessonLine(lesson: LessonChoice) {
  return `${difficultyName(lesson.challenge)} · ${lesson.minutes} min`
}

// What a student should aim for in the time: about one finding per 75
// seconds, at least 3, never more than the case holds. Shown only; the score
// still counts every finding.
export function findingGoal(lesson: { minutes: number; findings: number }) {
  return Math.min(
    lesson.findings,
    Math.max(3, Math.round(lesson.minutes * 0.8)),
  )
}

// One choice per patient besides the recommended one: the lesson whose
// challenge is closest to the target. Ties go to the earlier catalog entry.
export function otherLessons(
  lessons: LessonChoice[],
  recommended: LessonChoice,
  target: number,
) {
  const byCase = new Map<string, LessonChoice>()
  for (const l of lessons) {
    if (l.caseId === recommended.caseId) continue
    const held = byCase.get(l.caseId)
    if (
      !held ||
      Math.abs(l.challenge - target) < Math.abs(held.challenge - target)
    )
      byCase.set(l.caseId, l)
  }
  return [...byCase.values()]
}
