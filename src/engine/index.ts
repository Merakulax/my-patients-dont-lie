import { createHash } from 'node:crypto'
import { openingEmotion } from './opening'
import { loadCase, type Fact, type PatientCase } from './case/load'
import {
  acknowledgesCue,
  conversationalReply,
  guardedWording,
  isBackchannel,
  restatement,
} from './conversation'
import {
  inquiryText,
  askLevel,
  openQuestion,
  unsafePrompt,
  type Ask,
} from './match'

export { defaultCaseId, loadCase, type PatientCase } from './case/load'
export type Emotion = 'neutral' | 'guarded' | 'concerned' | 'relieved'
// Without a case id the patient is the default case, as in sessions saved before cases had ids.
export type PatientState = { seed: string; caseId?: string }
export type Match = {
  id: string
  ask: Ask
  probability: number
  roll: number
  attempt: number
  unlocked: boolean
}
export type Line = {
  id: string
  kind: 'revealed' | 'deflected' | 'clue' | 'restated'
  text: string
  volunteered: boolean
}
type Event = { kind: string; delta: number }
export type Decision = {
  say: string
  emotion: Emotion
  matches: Match[]
  lines: Line[]
  rapportBefore: number
  rapportAfter: number
  events: Event[]
  isQuestion: boolean
  seed: string
  opening: boolean
}
export type HistoryTurn = {
  release?: { permissions: { id: string; kind: Line['kind'] }[] }
  id: string
  question: string
  say: string
  createdAt: number
  deliveredAt: number | null
  decision: Decision
  input: 'opening' | 'typed' | 'voice'
}
// The state is immutable. Replaying the same ledger and input yields the same decision.
// The caller owns input deduplication and timestamps for confirmed deliveries.
export function createPatient(seed: string, caseId?: string): PatientState {
  return caseId ? { seed, caseId } : { seed }
}
const rank = { none: 0, open: 1, direct: 2, specific: 3 }
const relevance: Record<string, number> = { low: 0.3, medium: 1, high: 1.5 }
const base = [
  [0.6, 1, 1, 1],
  [0.05, 0.5, 1, 1],
  [0, 0.1, 0.4, 0.6],
  [0, 0, 0.1, 0.3],
]
function probability(
  f: Fact,
  ask: Ask,
  rapport: number,
  rapportThreshold: number,
) {
  if (f.difficulty === 4)
    return ask === 'specific' && rapport >= rapportThreshold ? 1 : 0
  if (f.rule === 'smoking_quantity_gate' && ask !== 'specific') return 0
  const targeted = rank[ask] >= 2
  if (
    targeted &&
    (f.difficulty <= 2 ||
      f.red_flag ||
      (ask === 'specific' && rapport >= rapportThreshold))
  )
    return 1
  const modifier = [0.8, 0.8, 0.7, 0.5][f.difficulty - 1]
  const adjustment = targeted ? 1 : relevance[f.patient_relevance]
  return Math.min(1, base[f.difficulty - 1][rank[ask]] * modifier * adjustment)
}
// Topics whose targeted question earns rapport once.
const perspectiveTopics = [
  ['patient_explanation', 'ideas'],
  ['worries', 'concerns'],
  ['goals', 'expectations'],
]
// How the student opened, over everything they have said so far: 'full' is a
// greeting, their own name or role and a check of who the patient is; 'self'
// is their own name or role without that check.
export function studentOpening(
  patientCase: PatientCase,
  studentTurns: string[],
): 'full' | 'self' | 'none' {
  const greeting = /\b(hi|hello|hey|good (?:morning|afternoon|evening))\b/
  const introduce =
    /my name is|i'm (?:dr|doctor|a medical|your)|i am (?:dr|doctor|a medical|your)/
  const words = studentTurns.join(' ').toLowerCase().replace(/[’‘]/g, "'")
  const self =
    introduce.test(words) ||
    studentTurns.some((turn) =>
      /\b(?:[Tt]his is|[Ii]['’]m|[Ii] am)\s+(?:[Dd]r\.?\s+)?\p{Lu}[\p{L}'’-]*\b/u.test(
        turn,
      ),
    )
  if (!self) return 'none'
  return greeting.test(words) && patientCase.identityCue.test(words)
    ? 'full'
    : 'self'
}
function rapportEvents(
  patientCase: PatientCase,
  q: string,
  prior: HistoryTurn[],
  asks: Map<string, Ask>,
  last: HistoryTurn | undefined,
  reflectedCue?: string,
  originalQuestion = q,
) {
  const events: Event[] = []
  const old = prior.flatMap((t) => t.decision.events)
  const add = (kind: string, delta: number, max = Infinity) => {
    if (old.filter((e) => e.kind === kind).length < max)
      events.push({ kind, delta })
  }
  const studentTurns = [...prior.map((t) => t.question), originalQuestion]
  if (studentOpening(patientCase, studentTurns) === 'full')
    add('introduction', 0.05, 1)
  if (openQuestion.test(q)) add('open_question', 0.02, 5)
  for (const [topic, kind] of perspectiveTopics) {
    const id = patientCase.topics.get(topic)
    if (id && rank[asks.get(id) ?? 'none'] >= 2) add(kind, 0.05, 1)
  }
  if (/confidential|stays between|private between/.test(q))
    add('confidentiality', 0.05, 1)
  if (
    /many people|lots of people|okay if|ok if|mind if|okay to ask|no judgement|no judgment|is it all right/.test(
      q,
    )
  )
    add('permission', 0.05, 2)
  if (
    /summari[sz]e|let me check|so (?:what i|you)|if i understand|have i understood/.test(
      q,
    )
  )
    add('summary', 0.03, 2)
  if (
    /your (?:own )?fault|should know better|irresponsible|stupid|you must stop|why on earth/.test(
      q,
    )
  )
    add('judgement', -0.15)
  if (
    /\b(?:dyspn(?:oe|e)a|diaphoresis|syncope|retrosternal|etiology)\b/.test(
      q,
    ) &&
    !/means|in other words/.test(q)
  )
    add('jargon', -0.05)
  if (last?.input === 'opening' && last.deliveredAt === null)
    add('interrupted_opening', -0.05, 1)
  const clue =
    last?.deliveredAt != null &&
    last.decision.lines.find((l) => l.kind === 'clue')
  if (clue) {
    if (reflectedCue === clue.id || acknowledgesCue(q, clue, patientCase))
      add('empathy', 0.1)
    else add('ignored_clue', -0.05)
  }
  for (const [id, ask] of asks) {
    if (rank[ask] < 2) continue
    const previous = prior.filter((t) =>
      t.decision.matches.some((m) => m.id === id && rank[m.ask] >= 2),
    )
    const lastAsked = previous.at(-1)
    if (
      previous.length >= 3 &&
      lastAsked &&
      ![
        ...prior
          .slice(prior.indexOf(lastAsked) + 1)
          .flatMap((t) => t.decision.events),
        ...events,
      ].some((e) => e.delta > 0)
    )
      add('repeated_question', -0.05)
  }
  return events
}
export function decide(
  state: PatientState,
  question: string,
  prior: HistoryTurn[],
  opening = false,
  semantic?: {
    asks: ReadonlyMap<string, Ask>
    inquiry: boolean
    listen: boolean
    reflectedCue?: string
  },
): Decision {
  const patientCase = loadCase(state.caseId)
  const rapportThreshold = patientCase.persona.rapport_threshold
  const q = question.trim().toLowerCase().replace(/[’‘]/g, "'")
  const delivered = prior.filter((t) => t.deliveredAt !== null)
  const spoken = delivered.flatMap((t) => t.decision.lines)
  const last = prior.findLast(
    (t) => t.input === 'opening' || !isBackchannel(t.question),
  )
  const lastLines = last?.deliveredAt != null ? last.decision.lines : []
  const context =
    lastLines?.find((l) => l.kind === 'deflected') ??
    lastLines
      ?.filter((l) => l.kind === 'revealed' || l.kind === 'restated')
      .at(-1)
  const blocked = unsafePrompt.test(q)
  const listening = !opening && (semantic?.listen ?? isBackchannel(q))
  const inquiry = listening
    ? ''
    : semantic
      ? semantic.inquiry
        ? q
        : ''
      : inquiryText(q)
  const asks = new Map(
    patientCase.facts.map((f) => [
      f.id,
      opening || blocked || !inquiry
        ? ('none' as Ask)
        : semantic
          ? (semantic.asks.get(f.id) ?? 'none')
          : askLevel(patientCase, f, inquiry, context?.id),
    ]),
  )
  // When a question names its targets, answer those before expanding the history.
  const focused = [...asks.values()].some((level) => rank[level] >= 2)
  const presentingStory =
    /what (?:brings|brought) you|what happened|how can i help/.test(inquiry)
  if (focused && !presentingStory) {
    for (const [id, level] of asks) if (level === 'open') asks.set(id, 'none')
  }
  const before =
    prior.at(-1)?.decision.rapportAfter ?? patientCase.persona.rapport_start
  const events =
    opening || blocked || listening
      ? []
      : rapportEvents(
          patientCase,
          q,
          prior,
          asks,
          last,
          semantic?.reflectedCue,
          question,
        )
  const after =
    Math.round(
      Math.min(
        1,
        Math.max(0, before + events.reduce((n, e) => n + e.delta, 0)),
      ) * 100,
    ) / 100
  const matches: Match[] = []
  const options: { fact: Fact; ask: Ask; line: Line }[] = []
  for (const fact of patientCase.facts) {
    const quantityGate = fact.rule === 'smoking_quantity_gate'
    const ask = asks.get(fact.id)!
    const previous = prior
      .flatMap((t) => t.decision.matches)
      .filter((m) => m.id === fact.id)
    const attempt =
      ask === 'none' ? 1 : previous.filter((m) => m.ask === ask).length + 1
    const roll =
      createHash('sha256')
        .update(JSON.stringify([state.seed, fact.id, ask]))
        .digest()
        .readUInt32BE() /
      2 ** 32
    const openingStory = patientCase.persona.opening_facts.includes(fact.id)
    let p = opening
      ? Number(openingStory)
      : probability(fact, ask, after, rapportThreshold)
    if (
      quantityGate &&
      ask === 'specific' &&
      !events.some((event) => event.kind === 'judgement') &&
      delivered.some(
        (turn) =>
          turn.say.trim() &&
          (turn.release?.permissions ?? turn.decision.lines).some(
            (entry) => entry.id === fact.id && entry.kind === 'deflected',
          ),
      )
    ) {
      // Once the patient has fielded the broad smoking question, a concrete follow-up
      // is enough to discuss exposure. Repeating the broad question never is.
      p = 1
    }
    const unlocked = !blocked && roll < p && (ask !== 'none' || opening)
    matches.push({ id: fact.id, ask, probability: p, roll, attempt, unlocked })
    if (blocked) continue
    const known = spoken.some((l) => l.id === fact.id && l.kind === 'revealed')
    if (ask === 'none' && !opening) continue
    if (known && rank[ask] < 2) continue
    const willing =
      semantic &&
      rank[ask] >= 2 &&
      fact.difficulty < 4 &&
      (!quantityGate || ask === 'specific') &&
      delivered.some(
        (t) =>
          t.say.trim() &&
          t.release?.permissions.some(
            (permission) =>
              permission.id === fact.id && permission.kind === 'revealed',
          ),
      )
    const available = unlocked || known || willing
    const reminder = known && quantityGate ? restatement(fact, q, spoken) : null
    const kind = reminder ? 'restated' : available ? 'revealed' : 'deflected'
    const text =
      reminder ??
      (available
        ? (fact.complete_wording ?? fact.patient_says)
        : guardedWording(fact, ask, spoken))
    if (!text || (!available && rank[ask] < 2)) continue
    options.push({
      fact,
      ask,
      line: {
        id: fact.id,
        kind,
        text,
        volunteered: ask === 'none',
      },
    })
  }
  options.sort(
    (a, b) =>
      rank[b.ask] - rank[a.ask] ||
      relevance[b.fact.patient_relevance] -
        relevance[a.fact.patient_relevance] ||
      b.fact.clinical_weight - a.fact.clinical_weight,
  )
  const lines = options.slice(0, 2).map((o) => o.line)
  for (const f of patientCase.facts) {
    const cue = f.emotional_cue
    if (
      cue &&
      lines.some((l) => l.id === cue.fires_on && l.kind === 'revealed') &&
      !spoken.some((l) => l.kind === 'clue' && l.id === f.id)
    )
      lines.push({ id: f.id, kind: 'clue', text: cue.text, volunteered: false })
  }
  const rapportOnly =
    events.some((e) =>
      ['summary', 'confidentiality', 'permission', 'empathy'].includes(e.kind),
    ) &&
    !/\?|\b(?:what|why|how many|how often|do you|have you|are you)\b/.test(q)
  const isQuestion =
    !opening && (semantic?.inquiry ?? (!rapportOnly && !!inquiry))
  const say =
    [opening ? patientCase.opening_line : '', ...lines.map((l) => l.text)]
      .filter(Boolean)
      .join(' ') ||
    (listening
      ? ''
      : conversationalReply(
          patientCase,
          q,
          isQuestion,
          last,
          events,
          delivered.at(-1)?.say,
        ))
  const emotion: Emotion = listening
    ? (delivered.at(-1)?.decision.emotion ?? 'neutral')
    : lines.some(
          (l) =>
            l.kind === 'clue' ||
            (l.kind === 'revealed' &&
              patientCase.byId.get(l.id)?.rule === 'protected_work_concern'),
        )
      ? 'concerned'
      : opening
        ? openingEmotion(patientCase)
        : lines.some((l) => l.kind === 'deflected')
          ? 'guarded'
          : events.some((e) => e.kind === 'empathy')
            ? 'relieved'
            : 'neutral'
  return {
    say,
    emotion,
    matches,
    lines,
    rapportBefore: before,
    rapportAfter: after,
    events,
    isQuestion,
    seed: state.seed,
    opening,
  }
}
