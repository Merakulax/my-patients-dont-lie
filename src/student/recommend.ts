import { SKILLS, type SkillId, type StudentModel } from './model'

type Candidate = { lessonId: string; challenge: number; focus: SkillId[] }

const NAMES = Object.fromEntries(SKILLS.map((s) => [s.id, s.name])) as Record<
  SkillId,
  string
>

export function targetChallenge(model: StudentModel): 1 | 2 | 3 {
  const levels = Object.values(model.levels)
  const mean = levels.reduce((a, b) => a + b, 0) / levels.length
  if (model.sessions === 0 || mean < 45) return 1
  return mean < 70 ? 2 : 3
}

export function recommend<L extends Candidate>(
  model: StudentModel,
  lessons: L[],
): { lesson: L; target: 1 | 2 | 3; reason: string; focus: SkillId[] } {
  const target = targetChallenge(model)
  let best = lessons[0]
  let bestScore = -Infinity
  for (const lesson of lessons) {
    const need = lesson.focus.reduce((s, k) => s + (100 - model.levels[k]), 0)
    const score =
      need -
      30 * Math.abs(lesson.challenge - target) -
      (lesson.lessonId === model.lastLessonId ? 40 : 0)
    if (score > bestScore) {
      best = lesson
      bestScore = score
    }
  }
  const focus = [...best.focus].sort(
    (a, b) => model.levels[a] - model.levels[b],
  )
  return { lesson: best, target, reason: reasonFor(focus), focus }
}

function reasonFor(focus: SkillId[]) {
  const names = focus.map((k) => NAMES[k])
  if (names.length === 1) return `${names[0]} is the skill to train next.`
  const head = names.slice(0, -1).join(', ')
  return `${head} and ${names[names.length - 1]} are your ${names.length === 2 ? 'two ' : ''}weakest skills here.`
}
