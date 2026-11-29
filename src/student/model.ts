import type { Grade } from '../shared/session'

export type SkillId =
  | 'complaint'
  | 'red_flags'
  | 'background'
  | 'perspective'
  | 'rapport'
  | 'structure'

export type SkillChange = {
  skill: SkillId
  before: number
  after: number
  evidence: number | null // null: not practised this session
  reasons: { sign: '+' | '-'; text: string }[]
}

export type SessionChange = {
  sessionId: string
  lessonId: string
  at: number
  changes: SkillChange[]
}

export type StudentModel = {
  version: 1
  levels: Record<SkillId, number>
  sessions: number
  lastLessonId: string | null
  history: SessionChange[] // newest first, at most 10
}

export const SKILLS: { id: SkillId; name: string; explanation: string }[] = [
  {
    id: 'complaint',
    name: 'Exploring the complaint',
    explanation:
      'How fully you worked out the main problem: when it started, what brings it on, how it feels.',
  },
  {
    id: 'red_flags',
    name: 'Warning signs',
    explanation:
      'Whether you asked about the signs that would make this urgent.',
  },
  {
    id: 'background',
    name: 'Background and risks',
    explanation:
      'Past illnesses, medicines, allergies, family, work and habits.',
  },
  {
    id: 'perspective',
    name: "Patient's perspective",
    explanation:
      'What the patient thinks is wrong, what worries them and what they hope for.',
  },
  {
    id: 'rapport',
    name: 'Building trust',
    explanation:
      'How you opened, the words you chose and how you reacted when the patient showed emotion.',
  },
  {
    id: 'structure',
    name: 'Structure and focus',
    explanation:
      'Going from open to focused questions, avoiding repeats and closing with a summary.',
  },
]

export const FACT_CATEGORIES: Partial<Record<SkillId, string[]>> = {
  complaint: ['chief_complaint', 'hpi', 'associated', 'negative'],
  red_flags: ['red_flag'],
  background: [
    'pmh',
    'meds',
    'allergies',
    'family',
    'social',
    'identification',
  ],
  perspective: ['ice'],
}
const DIMENSION_NAMES: Partial<Record<SkillId, string[]>> = {
  rapport: ['Opening', 'Lay language', 'Responding to emotional clues'],
  structure: ['Open to focused questions', 'Closing summary'],
}

// The skill a finding category or a communication dimension belongs to.
export function skillForCategory(category: string): SkillId | null {
  for (const [id, categories] of Object.entries(FACT_CATEGORIES))
    if (categories.includes(category)) return id as SkillId
  return null
}
export function skillForDimension(name: string): SkillId | null {
  for (const [id, names] of Object.entries(DIMENSION_NAMES))
    if (names.includes(name)) return id as SkillId
  return null
}
export const isFactSkill = (id: SkillId) => !!FACT_CATEGORIES[id]

// How far one session moves a level towards what the student just showed.
// Early on gains count more than drops, so a new student sees progress and a
// weak first case does not sink them. Over the first RAMP_SESSIONS sessions
// this shifts the other way, so an established level is harder to inflate and
// a slip shows. The mean of the two rates stays at 0.3 throughout.
const RATE_EARLY = { up: 0.45, down: 0.15 }
const RATE_LATE = { up: 0.25, down: 0.35 }
const RAMP_SESSIONS = 10

export function learningRate(sessions: number, rising: boolean) {
  const t = Math.min(1, Math.max(0, sessions) / RAMP_SESSIONS)
  const [early, late] = rising
    ? [RATE_EARLY.up, RATE_LATE.up]
    : [RATE_EARLY.down, RATE_LATE.down]
  return early + (late - early) * t
}
const MIN_QUESTIONS = 3
const MAX_HISTORY = 10

export function baseModel(): StudentModel {
  return {
    version: 1,
    levels: {
      complaint: 30,
      red_flags: 30,
      background: 30,
      perspective: 30,
      rapport: 30,
      structure: 30,
    },
    sessions: 0,
    lastLessonId: null,
    history: [],
  }
}

export function levelName(level: number) {
  if (level < 40) return 'Starting'
  if (level < 60) return 'Developing'
  if (level < 80) return 'Solid'
  return 'Strong'
}

type Fact = Grade['facts'][number]
type Dimension = { name: string; score: number }

function skillFacts(report: Grade, skill: SkillId): Fact[] {
  const categories = FACT_CATEGORIES[skill]
  return categories
    ? report.facts.filter((f) => categories.includes(f.category))
    : []
}

// Dimensions count as (score - 1) / 4 * 100. Efficiency joins structure as a pseudo dimension.
function skillDimensions(report: Grade, skill: SkillId): Dimension[] {
  const names = DIMENSION_NAMES[skill]
  if (!names) return []
  const found: Dimension[] = report.dimensions
    .filter((d) => names.includes(d.name))
    .map((d) => ({ name: d.name, score: d.score }))
  if (skill === 'structure')
    found.push({ name: 'Efficiency', score: 1 + (report.efficiency / 100) * 4 })
  return found
}

// The student never got to this finding: no question aimed at it, nothing
// heard about it. A finding that was asked about and deflected is not this.
const untouched = (f: Fact) =>
  f.credit === 0 && f.questionTurnId == null && f.revealedAt == null

// `focus` lists the skills the lesson is there to train. A short visit cannot
// reach every area, so a finding skill the student never got to gives no
// evidence (null, "Not practised") and its level stays. Two exceptions still
// count as 0: a focus skill of the lesson, and a skill that holds a critical
// finding, because leaving those out is the mistake the lesson is about.
export function skillEvidence(
  report: Grade,
  focus: SkillId[] = [],
): Record<SkillId, number | null> {
  const result = {} as Record<SkillId, number | null>
  for (const { id } of SKILLS) {
    if (FACT_CATEGORIES[id]) {
      const facts = skillFacts(report, id)
      const weight = facts.reduce((s, f) => s + f.weight, 0)
      const skipped =
        !focus.includes(id) &&
        facts.every(untouched) &&
        !facts.some((f) => f.critical)
      result[id] =
        facts.length && weight > 0 && !skipped
          ? (100 * facts.reduce((s, f) => s + f.points, 0)) / weight
          : null
    } else {
      const dims = skillDimensions(report, id)
      result[id] = dims.length
        ? dims.reduce((s, d) => s + ((d.score - 1) / 4) * 100, 0) / dims.length
        : null
    }
  }
  return result
}

const DIMENSION_REASONS: Record<
  string,
  { minus: (s: string) => string; plus: (s: string) => string }
> = {
  Opening: {
    minus: (s) =>
      s.startsWith('3')
        ? `Introduced yourself, but did not check who the patient is (${s}).`
        : `No introduction (${s}).`,
    plus: (s) => `Introduced yourself (${s}).`,
  },
  'Lay language': {
    minus: (s) => `Medical jargon used (${s}).`,
    plus: (s) => `Plain language throughout (${s}).`,
  },
  'Responding to emotional clues': {
    minus: (s) => `Emotional clues went unanswered (${s}).`,
    plus: (s) => `Responded to emotional clues (${s}).`,
  },
  'Open to focused questions': {
    minus: (s) => `No move from open to focused questions (${s}).`,
    plus: (s) => `Opened wide, then focused (${s}).`,
  },
  'Closing summary': {
    minus: (s) => `No closing summary (${s}).`,
    plus: (s) => `Closed with a summary (${s}).`,
  },
  Efficiency: {
    minus: (s) => `Many questions uncovered nothing new (${s}).`,
    plus: (s) => `Efficient questioning (${s}).`,
  },
}

// Case files may or may not end a finding with a full stop.
const sentence = (text: string) => `${text.trim().replace(/\.+$/, '')}.`

function reasonsFor(report: Grade, skill: SkillId): SkillChange['reasons'] {
  const reasons: SkillChange['reasons'] = []
  if (FACT_CATEGORIES[skill]) {
    const facts = skillFacts(report, skill)
    const missed = facts
      .filter((f) => f.credit < 1)
      .sort((a, b) => b.weight * (1 - b.credit) - a.weight * (1 - a.credit))[0]
    const found = facts
      .filter((f) => f.credit >= 1)
      .sort((a, b) => b.weight - a.weight)[0]
    if (missed)
      reasons.push({
        sign: '-',
        text: `${missed.status === 'missed' ? 'Missed' : 'Not fully explored'}: ${sentence(missed.truth)}`,
      })
    if (found)
      reasons.push({ sign: '+', text: `Found: ${sentence(found.truth)}` })
    return reasons
  }
  const dims = skillDimensions(report, skill)
  if (!dims.length) return reasons
  const sorted = [...dims].sort((a, b) => a.score - b.score)
  const low = sorted[0]
  const high = sorted[sorted.length - 1]
  const fmt = (d: Dimension) =>
    d.name === 'Efficiency'
      ? `${Math.round(report.efficiency)}%`
      : `${Math.round(d.score)}/5`
  // Disjoint thresholds keep the sign and the shown score consistent.
  if (low.score <= 3)
    reasons.push({
      sign: '-',
      text: DIMENSION_REASONS[low.name].minus(fmt(low)),
    })
  if (high.score >= 4)
    reasons.push({
      sign: '+',
      text: DIMENSION_REASONS[high.name].plus(fmt(high)),
    })
  return reasons
}

export function applySession(
  model: StudentModel,
  report: Grade,
  sessionId: string,
  lessonId: string,
  now: number = Date.now(),
  // The skills this lesson trains; see skillEvidence.
  focus: SkillId[] = [],
): StudentModel {
  if (model.history.some((h) => h.sessionId === sessionId)) return model
  if (report.metrics.questions < MIN_QUESTIONS) return model
  const evidence = skillEvidence(report, focus)
  const levels = { ...model.levels }
  const changes: SkillChange[] = SKILLS.map(({ id }) => {
    const before = model.levels[id]
    const e = evidence[id]
    if (e === null)
      return { skill: id, before, after: before, evidence: null, reasons: [] }
    const rate = learningRate(model.sessions, e > before)
    const after = Math.round(before + rate * (e - before))
    levels[id] = after
    return {
      skill: id,
      before,
      after,
      evidence: Math.round(e),
      reasons: reasonsFor(report, id),
    }
  })
  return {
    version: 1,
    levels,
    sessions: model.sessions + 1,
    lastLessonId: lessonId,
    history: [
      { sessionId, lessonId, at: now, changes },
      ...model.history,
    ].slice(0, MAX_HISTORY),
  }
}
