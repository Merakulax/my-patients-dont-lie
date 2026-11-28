import {
  FACT_CATEGORIES,
  SKILLS,
  type SkillId,
  type StudentModel,
} from './model'
import { TIPS } from './tips'

// The hint waits until the student has asked this many questions.
export const HINT_AFTER_QUESTIONS = 3

type CoachTurn = {
  input: string
  ignoredInput?: string
  decision: {
    isQuestion: boolean
    matches: { id: string; ask: string }[]
    events: { kind: string }[]
  }
}

// Skills the student has already worked on in this interview: a question that
// asked about a fact of the skill's categories, or a rapport or structure
// move the engine recognised. Asking counts even when the patient deflected.
export function coachProgress(
  turns: CoachTurn[],
  categoryOf: (factId: string) => string | undefined,
): { questions: number; practised: SkillId[] } {
  const asked = turns.filter((t) => t.input !== 'opening' && !t.ignoredInput)
  const practised = new Set<SkillId>()
  for (const t of asked) {
    for (const m of t.decision.matches) {
      if (m.ask === 'none') continue
      const category = categoryOf(m.id)
      for (const [skill, categories] of Object.entries(FACT_CATEGORIES))
        if (category && categories.includes(category))
          practised.add(skill as SkillId)
    }
    const kinds = t.decision.events.map((e) => e.kind)
    if (kinds.includes('introduction') || kinds.includes('empathy'))
      practised.add('rapport')
    if (kinds.includes('open_question') || kinds.includes('summary'))
      practised.add('structure')
  }
  return {
    questions: asked.filter((t) => t.decision.isQuestion).length,
    practised: SKILLS.map((s) => s.id).filter((id) => practised.has(id)),
  }
}

export type Hint = { skill: SkillId; lead: string; tip: string }

// One hint from the stored tips: a focus skill of the lesson the student has
// not touched yet. A skill that dropped last session comes first, then the
// weakest. `force` ignores what was practised, for the demo.
export function chooseHint(
  model: StudentModel,
  focus: SkillId[],
  practised: SkillId[],
  force = false,
): Hint | null {
  const last = model.history[0]?.changes ?? []
  const dropped = (id: SkillId) =>
    last.some((c) => c.skill === id && c.after < c.before)
  const open = focus.filter((id) => force || !practised.includes(id))
  const skill = [...open].sort(
    (a, b) =>
      Number(dropped(b)) - Number(dropped(a)) ||
      model.levels[a] - model.levels[b],
  )[0]
  if (!skill) return null
  const name = SKILLS.find((s) => s.id === skill)!.name
  const lead =
    model.sessions === 0
      ? 'New to this? Try this'
      : dropped(skill)
        ? 'Last time this slipped'
        : name
  return { skill, lead, tip: TIPS[skill][model.sessions % 2] }
}
