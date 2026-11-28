import {
  FACT_CATEGORIES,
  SKILLS,
  type SkillId,
  type StudentModel,
} from './model'

// The hint waits until the student has asked this many questions.
export const HINT_AFTER_QUESTIONS = 3

type CoachTurn = {
  input: string
  ignoredInput?: string
  decision: {
    isQuestion: boolean
    matches: { id: string; ask: string }[]
    lines: { id: string; kind: string }[]
    events: { kind: string }[]
  }
}
type CoachFact = {
  id: string
  category: string
  clinical_weight: number
  difficulty: number
  debrief_hint: string
}

// What is still missing, per skill: a question the student could ask next.
// `ask` is a question from the case's own debrief hints; `tip` is a technique
// move the student has not made yet.
export type CoachGap = { kind: 'ask' | 'tip'; text: string }
export type CoachState = {
  questions: number
  practised: SkillId[]
  gaps: Partial<Record<SkillId, CoachGap>>
}

// Difficulty 4 is the hidden layer a patient only shares with trust; its
// question would give the secret away. A follow-up question only makes sense
// after the patient's own words, so neither is suggested.
const usable = (f: CoachFact) =>
  f.difficulty < 4 &&
  !!f.debrief_hint.trim() &&
  !/^follow up\b/i.test(f.debrief_hint.trim())

const skillOf = (category: string) =>
  (Object.entries(FACT_CATEGORIES) as [SkillId, string[]][]).find(([, c]) =>
    c.includes(category),
  )?.[0]

// Reads this interview so far. A fact counts as covered once any question
// asked about it (even if the patient deflected) or the patient said it, so
// a hint never suggests something already asked or already told.
export function coachState(
  turns: CoachTurn[],
  facts: CoachFact[],
  inScope: (id: string) => boolean = () => true,
): CoachState {
  const asked = turns.filter((t) => t.input !== 'opening' && !t.ignoredInput)
  const covered = new Set<string>()
  const practised = new Set<SkillId>()
  const byId = new Map(facts.map((f) => [f.id, f]))
  for (const t of turns) {
    if (t.ignoredInput) continue
    for (const l of t.decision.lines)
      if (l.kind === 'revealed' || l.kind === 'restated') covered.add(l.id)
  }
  for (const t of asked) {
    for (const m of t.decision.matches) {
      if (m.ask === 'none') continue
      covered.add(m.id)
      const skill = skillOf(byId.get(m.id)?.category ?? '')
      if (skill) practised.add(skill)
    }
  }
  const kinds = asked.flatMap((t) => t.decision.events.map((e) => e.kind))
  const introduced = kinds.includes('introduction')
  const empathy = kinds.includes('empathy')
  const ignoredClue = kinds.includes('ignored_clue')
  const opened = kinds.includes('open_question')
  if (introduced || empathy) practised.add('rapport')
  if (opened || kinds.includes('summary')) practised.add('structure')

  const gaps: CoachState['gaps'] = {}
  // The most important fact not covered yet; easier ones first on a tie.
  const open = facts
    .filter((f) => inScope(f.id) && !covered.has(f.id) && usable(f))
    .sort(
      (a, b) =>
        b.clinical_weight - a.clinical_weight || a.difficulty - b.difficulty,
    )
  for (const f of open) {
    const skill = skillOf(f.category)
    if (skill && !gaps[skill])
      gaps[skill] = { kind: 'ask', text: f.debrief_hint.trim() }
  }
  if (!introduced)
    gaps.rapport = {
      kind: 'tip',
      text: 'Introduce yourself with your name and role before you go on.',
    }
  else if (ignoredClue && !empathy)
    gaps.rapport = {
      kind: 'tip',
      text: 'The patient showed a feeling. Name it before your next question.',
    }
  if (!opened)
    gaps.structure = {
      kind: 'tip',
      text: 'Give one open question a chance: ask the patient to tell it in their own words.',
    }
  return {
    questions: asked.filter((t) => t.decision.isQuestion).length,
    practised: SKILLS.map((s) => s.id).filter((id) => practised.has(id)),
    gaps,
  }
}

export type Hint = { skill: SkillId; lead: string } & CoachGap

// One hint for a focus skill of the lesson that still has a gap. A skill not
// touched at all comes first, then one that dropped last session, then the
// weakest. `force` (the demo) falls back to any skill with a gap.
export function chooseHint(
  model: StudentModel,
  focus: SkillId[],
  coach: Pick<CoachState, 'practised' | 'gaps'>,
  force = false,
): Hint | null {
  const last = model.history[0]?.changes ?? []
  const dropped = (id: SkillId) =>
    last.some((c) => c.skill === id && c.after < c.before)
  const rank = (ids: SkillId[]) =>
    ids
      .filter((id) => coach.gaps[id])
      .sort(
        (a, b) =>
          Number(coach.practised.includes(a)) -
            Number(coach.practised.includes(b)) ||
          Number(dropped(b)) - Number(dropped(a)) ||
          model.levels[a] - model.levels[b],
      )[0]
  const skill =
    rank(focus) ?? (force ? rank(SKILLS.map((s) => s.id)) : undefined)
  if (!skill) return null
  const gap = coach.gaps[skill]!
  const name = SKILLS.find((s) => s.id === skill)!.name
  const lead =
    model.sessions === 0
      ? gap.kind === 'ask'
        ? 'Not asked yet'
        : 'New to this? Try this'
      : dropped(skill)
        ? `Last time ${name.toLowerCase()} slipped`
        : name
  return { skill, lead, ...gap }
}
