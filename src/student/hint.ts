import {
  SKILLS,
  skillForCategory,
  type SkillId,
  type StudentModel,
} from './model'
import { COACH_QUESTIONS } from './coach-questions'

// The hint waits until the student has asked this many questions.
export const HINT_AFTER_QUESTIONS = 3

type CoachTurn = {
  input: string
  ignoredInput?: string
  deliveredAt: number | null
  audit?: { supported: { id: string }[] }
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
  topic: string
  clinical_weight: number
  difficulty: number
}

// What is still missing, per skill: a question the student could ask next
// ('ask'), or a technique move they have not made yet ('tip').
export type CoachGap = { kind: 'ask' | 'tip'; text: string }
export type CoachState = {
  questions: number
  practised: SkillId[]
  gaps: Partial<Record<SkillId, CoachGap>>
}

const TARGETED = new Set(['direct', 'specific'])

// Reads the interview so far. A fact counts as covered once a targeted
// question asked about it (even if the patient deflected) or the patient said
// it. An open question alone covers nothing: it touches a whole category but
// the patient answers with one or two things. Only delivered turns count as
// questions, so in voice mode the hint waits until the patient has answered.
export function coachState(
  turns: CoachTurn[],
  facts: CoachFact[],
  inScope: (id: string) => boolean = () => true,
): CoachState {
  const valid = turns.filter((t) => !t.ignoredInput)
  const delivered = valid.filter((t) => t.deliveredAt !== null)
  const asked = valid.filter((t) => t.input !== 'opening')
  const byId = new Map(facts.map((f) => [f.id, f]))
  const covered = new Set<string>()
  const practised = new Set<SkillId>()
  const touch = (id: string) => {
    covered.add(id)
    const skill = skillForCategory(byId.get(id)?.category ?? '')
    if (skill) practised.add(skill)
  }
  for (const t of delivered) {
    for (const l of t.decision.lines)
      if (l.kind === 'revealed' || l.kind === 'restated') covered.add(l.id)
    // Voice turns get their lines after review; the audit knows earlier.
    for (const s of t.audit?.supported ?? []) covered.add(s.id)
  }
  for (const t of asked)
    for (const m of t.decision.matches) if (TARGETED.has(m.ask)) touch(m.id)

  const kinds = asked.flatMap((t) => t.decision.events.map((e) => e.kind))
  const introduced = kinds.includes('introduction')
  const opened = kinds.includes('open_question')
  if (introduced || kinds.includes('empathy')) practised.add('rapport')
  if (opened || kinds.includes('summary')) practised.add('structure')

  const gaps: CoachState['gaps'] = {}
  const open = facts
    .filter(
      (f) => inScope(f.id) && !covered.has(f.id) && COACH_QUESTIONS[f.topic],
    )
    .sort(
      (a, b) =>
        b.clinical_weight - a.clinical_weight || a.difficulty - b.difficulty,
    )
  for (const f of open) {
    const skill = skillForCategory(f.category)
    if (skill && !gaps[skill])
      gaps[skill] = { kind: 'ask', text: COACH_QUESTIONS[f.topic]! }
  }
  // The engine only credits empathy in the turn right after the feeling, so
  // this tip is offered only while the last answer still carries one.
  const last = delivered.at(-1)
  if (last?.decision.lines.some((l) => l.kind === 'clue'))
    gaps.rapport = {
      kind: 'tip',
      text: 'The patient just showed a feeling. Acknowledge it before you go on.',
    }
  else if (!introduced)
    gaps.rapport = {
      kind: 'tip',
      text: 'Greet the patient, say who you are, and check their name.',
    }
  if (!opened)
    gaps.structure = {
      kind: 'tip',
      text: 'Try one open question: ask them to tell it in their own words.',
    }
  return {
    questions: delivered.filter(
      (t) => t.input !== 'opening' && t.decision.isQuestion,
    ).length,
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
  const lead = dropped(skill)
    ? 'Slipped last time'
    : gap.kind === 'ask'
      ? 'Not asked yet'
      : model.sessions === 0
        ? 'New to this?'
        : 'Try this'
  return { skill, lead, ...gap }
}
