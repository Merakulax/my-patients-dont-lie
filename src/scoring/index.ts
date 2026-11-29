import {
  loadCase,
  studentOpening,
  type HistoryTurn,
  type PatientCase,
} from '../engine'
import { findingTarget } from '../shared/par'

import { claimParts, type SpeechAudit } from './claims'
import {
  hasWords,
  transcriptWords,
  type DecisionQuestionSource,
  type InputTranscript,
} from '../shared/session'

type GradingTurn = Omit<HistoryTurn, 'release'> & {
  audit?: SpeechAudit
  inputTranscript?: InputTranscript
  ignoredInput?: 'empty_transcript'
  decisionQuestionSource?: DecisionQuestionSource
  intent?: { question: string }
  heardAt?: number
  release?: {
    permissions: {
      id: string
      kind: HistoryTurn['decision']['lines'][number]['kind']
      volunteered?: boolean
    }[]
  }
}
type Citation = { part: number; meaning: string; quote: string; turnId: string }

function spokenWords(turn: GradingTurn): {
  question: string
  questionLabel: string
  inputTranscriptStatus?: InputTranscript['status']
  interpretation?: string
  gateInterpretation?: string
} {
  const transcript = turn.inputTranscript
  if (turn.input !== 'voice' || !transcript) {
    return {
      question: turn.question,
      questionLabel:
        turn.input === 'voice'
          ? 'Spoken question (paraphrase)'
          : turn.input === 'typed'
            ? 'Typed question'
            : 'Opening',
    }
  }
  const text =
    transcript.status === 'completed' && hasWords(transcript.text)
      ? transcript.text!
      : ''
  const differs =
    turn.question.trim() &&
    (!text || transcriptWords(turn.question) !== transcriptWords(text))
  const gateQuestion =
    turn.decisionQuestionSource === 'speech_transcript'
      ? turn.intent?.question
      : undefined
  const gateDiffers =
    gateQuestion?.trim() &&
    transcriptWords(gateQuestion) !== transcriptWords(text) &&
    transcriptWords(gateQuestion) !== transcriptWords(turn.question)
  return {
    question: text,
    questionLabel: text ? 'Speech transcript' : 'Speech transcript unavailable',
    inputTranscriptStatus: transcript.status,
    ...(differs ? { interpretation: turn.question } : {}),
    ...(gateDiffers ? { gateInterpretation: gateQuestion } : {}),
  }
}

const outcomes = {
  found: [1, 'Found'],
  found_after_probe: [1, 'Found after digging'],
  volunteered_followed_up: [1, 'Found'],
  asked_specific_low_rapport: [
    0.75,
    'Asked specifically, concern remained unexplored',
  ],
  volunteered_not_followed: [0.5, 'Heard, not explored'],
  asked_unanswered: [0.25, 'Relevant question, finding remained unanswered'],
  smoking_acknowledged: [
    0.25,
    'Smoking acknowledged, amount and duration unconfirmed',
  ],
  deflection_accepted: [0.25, 'Deflection accepted'],
  asked_direct_failed: [0.25, 'Asked, could be more specific'],
  missed: [0, 'Missed'],
} as const
type Status = keyof typeof outcomes
const groupsByCategory: Record<string, string> = {
  chief_complaint: 'Presenting complaint',
  hpi: 'Presenting complaint',
  associated: 'Presenting complaint',
  negative: 'Presenting complaint',
  red_flag: 'Red flags',
  pmh: 'Background',
  meds: 'Background',
  allergies: 'Background',
  family: 'Background',
  social: 'Social',
  identification: 'Social',
  ice: 'Ideas, concerns and expectations',
}
// Under this many student turns an interview is too short to expect a closing
// summary, so its absence is not held against the student.
const SHORT_INTERVIEW_TURNS = 5
const pct = (fraction: number) =>
  Math.round(Math.max(0, Math.min(1, fraction)) * 100)
// A scope grades part of the case. `length` is the name the report shows for it.
export type Scope = {
  length: 'quick'
  factIds: string[]
  timeBudgetS: number
}
export function quickScope(patientCase: PatientCase = loadCase()): Scope {
  if (!patientCase.quick)
    throw new Error(`The case "${patientCase.case_id}" has no quick interview.`)
  const { fact_ids, time_budget_s } = patientCase.quick
  return { length: 'quick', factIds: [...fact_ids], timeBudgetS: time_budget_s }
}
export function evaluate(
  turns: GradingTurn[],
  startedAt: number,
  endedAt: number,
  scope?: Scope,
  patientCase: PatientCase = loadCase(),
) {
  const rapportThreshold = patientCase.persona.rapport_threshold
  const scoped = scope ? new Set(scope.factIds) : null
  const inScope = (id: string) => !scoped || scoped.has(id)
  const timeBudgetS = scope?.timeBudgetS ?? patientCase.time_budget_s
  // The time factor divides by the budget.
  if (!(timeBudgetS > 0))
    throw new RangeError('The time budget must be above 0 seconds.')
  const fullCreditUntilS = timeBudgetS / 2
  const evidence = turns
    .filter((t) => t.createdAt <= endedAt)
    .map((t) => ({
      ...t,
      deliveredAt:
        t.deliveredAt !== null && t.deliveredAt <= endedAt
          ? t.deliveredAt
          : null,
    }))
  // A late empty caption can arrive after the patient has started talking. Preserve what was played
  // while attributing any verified facts he volunteered independently of a student question.
  for (const t of evidence) {
    if (t.ignoredInput === 'empty_transcript') {
      t.decision = { ...t.decision, isQuestion: false, matches: [], events: [] }
    }
  }
  const responded = (t: GradingTurn) =>
    !t.ignoredInput && Boolean(t.audit || t.decision.say)
  const audited = evidence.some((t) => t.audit)
  const citations = new Map<string, Map<number, Citation>>()
  const elicited = new Set<string>()
  const newlySupported = new Set<string>()
  const issues = evidence.flatMap((t) => {
    if (
      !t.audit ||
      (t.deliveredAt === null && !(t.heardAt != null && t.heardAt <= endedAt))
    )
      return []
    if (t.audit.status === 'verified' && !t.audit.deviations.length) return []
    return [
      {
        turnId: t.id,
        status: t.audit.status,
        transcript: t.say,
        deviations: t.audit.deviations,
      },
    ]
  })
  for (const t of evidence) {
    if (!t.audit) continue
    const verified =
      t.deliveredAt !== null &&
      t.audit.status === 'verified' &&
      !t.audit.deviations.length
    const original = t.decision.lines
    const lines = verified
      ? original.filter(
          (l) =>
            l.kind === 'clue' || (!t.ignoredInput && l.kind === 'deflected'),
        )
      : []
    t.decision = { ...t.decision, lines }
    if (!verified) continue
    for (const hit of t.audit.supported) {
      const fact = patientCase.byId.get(hit.id)
      if (!fact) continue
      const parts = claimParts(fact)
      if (!parts[hit.part] || !hit.quote.trim() || !t.say.includes(hit.quote))
        continue
      const entries = citations.get(hit.id) ?? new Map<number, Citation>()
      if (entries.has(hit.part)) continue
      const permission = t.release?.permissions.find(
        (p) => p.id === hit.id && p.kind === 'revealed',
      )
      const line = original.find(
        (l) => l.id === hit.id && l.kind === 'revealed',
      )
      if (!t.ignoredInput && !(permission?.volunteered ?? line?.volunteered))
        elicited.add(hit.id)
      entries.set(hit.part, {
        part: hit.part,
        meaning: parts[hit.part],
        quote: hit.quote,
        turnId: t.id,
      })
      citations.set(hit.id, entries)
      if (inScope(hit.id)) newlySupported.add(t.id)
      if (entries.size === parts.length) {
        lines.push({
          kind: 'revealed',
          id: hit.id,
          text: hit.quote,
          volunteered: !elicited.has(hit.id),
        })
      }
    }
  }
  const allFacts = patientCase.facts.map((f) => {
    let status: Status = 'missed'
    let trigger: HistoryTurn | null = null
    let inquiry: HistoryTurn | undefined
    let first: HistoryTurn | null = null
    let deflection: HistoryTurn | null = null
    let wordsTurnId: string | null = null
    let patientWords: string | null = null
    function offer(
      candidate: Status,
      t: HistoryTurn,
      source?: HistoryTurn,
      words?: string,
    ) {
      if (outcomes[candidate][0] > outcomes[status][0]) {
        status = candidate
        trigger = t
        wordsTurnId = source?.id ?? null
        patientWords = words ?? null
      }
    }
    for (const [i, t] of evidence.entries()) {
      const match = t.decision.matches.find((m) => m.id === f.id)
      if (audited && (match?.ask === 'specific' || match?.ask === 'direct'))
        inquiry ??= t
      const line =
        t.deliveredAt === null
          ? undefined
          : t.decision.lines.find((l) => l.id === f.id && l.kind !== 'clue')
      if (line?.kind === 'deflected') {
        deflection = t
        const smokingStatus =
          t.audit &&
          f.rule === 'smoking_quantity_gate' &&
          match?.ask === 'direct'
        offer(
          smokingStatus ? 'smoking_acknowledged' : 'deflection_accepted',
          t,
          t,
          line.text,
        )
      }
      if (line?.kind === 'revealed') {
        first ??= t
        if (line.volunteered) {
          const followup = evidence
            .slice(i + 1)
            .filter(responded)
            .slice(0, 2)
            .find((next) =>
              next.decision.matches.some(
                (m) => m.id === f.id && m.ask !== 'none',
              ),
            )
          offer(
            followup ? 'volunteered_followed_up' : 'volunteered_not_followed',
            followup ?? t,
            t,
            line.text,
          )
        } else
          offer(deflection ? 'found_after_probe' : 'found', t, t, line.text)
      }
      if (
        match?.ask === 'specific' &&
        t.decision.rapportAfter < rapportThreshold &&
        !match.unlocked
      )
        offer('asked_specific_low_rapport', t, line ? t : undefined, line?.text)
      if (
        t.audit?.status === 'verified' &&
        t.audit.deviations.length === 0 &&
        t.deliveredAt !== null &&
        match?.unlocked &&
        (match.ask === 'specific' || match.ask === 'direct') &&
        !line &&
        !t.audit.supported.some((part) => part.id === f.id)
      )
        offer('asked_unanswered', t, t, t.say)
      if (match?.ask === 'direct' && !match.unlocked && !line)
        offer('asked_direct_failed', t)
      if (
        t.decisionQuestionSource === 'realtime_audio' &&
        t.deliveredAt === null &&
        match?.unlocked &&
        (match.ask === 'direct' || match.ask === 'specific')
      )
        offer('asked_unanswered', t)
    }
    const [rubricCredit, rubricLabel] = outcomes[status as Status]
    const sources = Array.from(citations.get(f.id)?.values() ?? [])
    const required = claimParts(f).length
    const partial = !first && sources.length > 0
    const disclosureFraction = first ? 1 : sources.length / required
    const credit = partial
      ? Math.max(rubricCredit, disclosureFraction)
      : rubricCredit
    const label = partial
      ? `Partially disclosed (${sources.length}/${required})`
      : rubricLabel
    const weight =
      f.clinical_weight *
      (f.clinical_weight === 3 || f.red_flag
        ? 1
        : [1, 1, 0.75, 0.4][f.difficulty - 1])
    const elapsed =
      first?.deliveredAt != null
        ? Math.max(0, (first.deliveredAt - startedAt) / 1000)
        : null
    const timeFactor =
      f.clinical_weight === 3 && f.difficulty <= 2 && elapsed !== null
        ? 1 -
          0.3 *
            Math.min(
              1,
              Math.max(0, (elapsed - fullCreditUntilS) / fullCreditUntilS),
            )
        : 1
    const t = (trigger as HistoryTurn | null) ?? inquiry
    return {
      id: f.id,
      category: f.category,
      group: groupsByCategory[f.category],
      truth: f.truth,
      critical: f.clinical_weight === 3 || f.red_flag,
      weight,
      credit,
      timeFactor,
      points: weight * credit * timeFactor,
      status: partial ? 'partially_disclosed' : (status as Status),
      ...(audited
        ? {
            disclosureFraction,
            sources,
            // The parts of a partly disclosed finding the student has not heard yet.
            missing: partial
              ? claimParts(f).filter(
                  (_, part) => !sources.some((s) => s.part === part),
                )
              : [],
            inquiryLabel:
              inquiry && !first
                ? rubricCredit
                  ? rubricLabel
                  : 'Asked about this finding'
                : null,
          }
        : {}),
      label,
      hint: f.debrief_hint,
      question: (t && spokenWords(t).question) || null,
      input: t?.input ?? null,
      questionTurnId: t?.id ?? null,
      patientTurnId: wordsTurnId as string | null,
      patientWords: patientWords as string | null,
      revealedAt: first?.deliveredAt ?? null,
      deepFind: f.difficulty === 4 && first !== null,
    }
  })
  const facts = allFacts.filter((f) => inScope(f.id))
  const alsoFound = allFacts.filter(
    (f) => !inScope(f.id) && f.revealedAt !== null,
  )
  const ratio = (items: typeof facts) =>
    pct(
      items.reduce((s, f) => s + f.points, 0) /
        items.reduce((s, f) => s + f.weight, 0),
    )
  // The History ring measures the visit against what its time allows (the
  // target), not against every finding of the case. Critical findings always
  // count in full. The other findings share the remaining target places, by
  // weight, and can fill those places but never stand in for a critical one.
  const criticalFacts = facts.filter((f) => f.critical)
  const otherFacts = facts.filter((f) => !f.critical)
  const target = findingTarget({
    minutes: Math.round(timeBudgetS / 60),
    findings: facts.length,
    critical: criticalFacts.length,
    quick: scope?.length === 'quick',
  })
  const otherPlaces = Math.max(0, target - criticalFacts.length)
  const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)
  const otherTargetWeight = sum(
    otherFacts
      .map((f) => f.weight)
      .sort((a, b) => b - a)
      .slice(0, otherPlaces),
  )
  const targetWeight =
    sum(criticalFacts.map((f) => f.weight)) + otherTargetWeight
  const coverage = pct(
    (sum(criticalFacts.map((f) => f.points)) +
      Math.min(otherTargetWeight, sum(otherFacts.map((f) => f.points)))) /
      targetWeight,
  )
  const uncovered = (items: typeof facts) =>
    items.filter((f) => f.revealedAt !== null).length
  const targetFound =
    uncovered(criticalFacts) + Math.min(otherPlaces, uncovered(otherFacts))
  const groups = Object.fromEntries(
    [...new Set(facts.map((f) => f.group))].map((g) => [
      g,
      ratio(facts.filter((f) => f.group === g)),
    ]),
  )
  const totalWeight = facts.reduce((sum, f) => sum + f.weight, 0)
  const disclosureCoverage = pct(
    facts.reduce(
      (sum, f) =>
        sum +
        (f.disclosureFraction ?? Number(f.revealedAt !== null)) * f.weight,
      0,
    ) / totalWeight,
  )
  const untimedCoverage = pct(
    facts.reduce((sum, f) => sum + f.weight * f.credit, 0) / totalWeight,
  )
  const unresolvedCritical = facts
    .filter((f) => f.critical && f.revealedAt === null)
    .map((f) => ({ id: f.id, truth: f.truth, status: f.status, hint: f.hint }))
  const criticalMisses = facts
    .filter(
      (f) =>
        f.critical &&
        ['missed', 'deflection_accepted', 'smoking_acknowledged'].includes(
          f.status,
        ),
    )
    .map((f) => f.truth)
  const seen = new Set<string>()
  const seenDeflections = new Set<string>()
  const askedTargets = (t: GradingTurn) =>
    t.decision.matches.filter((m) => m.ask === 'specific' || m.ask === 'direct')
  // A question only about findings outside the scope neither helps nor hurts the scoped numbers.
  const offScope = (t: GradingTurn) => {
    const asked = askedTargets(t)
    return asked.length > 0 && asked.every((m) => !inScope(m.id))
  }
  const everyQuestion = evidence.filter((t) => t.decision.isQuestion)
  const questions = everyQuestion.filter((t) => !offScope(t))
  let useful = 0,
    redundant = 0,
    connected = 0,
    previousGroup = ''
  // Findings the patient offered unasked and the student has not yet asked
  // about. The first question about one is the follow-up the rubric asks for.
  const unexplored = new Set<string>()
  for (const t of evidence) {
    const lines = t.deliveredAt === null ? [] : t.decision.lines
    const targets = askedTargets(t).filter((m) => inScope(m.id))
    if (t.decision.isQuestion && !offScope(t)) {
      if (
        newlySupported.has(t.id) ||
        targets.some((m) => unexplored.has(m.id)) ||
        lines.some(
          (l) =>
            inScope(l.id) &&
            ((l.kind === 'deflected' && !seenDeflections.has(l.id)) ||
              (l.kind === 'revealed' && !seen.has(l.id))),
        )
      )
        useful++
      else if (targets.length && targets.every((m) => seen.has(m.id)))
        redundant++
      const group = facts.find((f) => f.id === targets[0]?.id)?.group
      if (
        (group && (group === previousGroup || !previousGroup)) ||
        t.decision.events.some((e) => e.kind === 'summary') ||
        t.decision.matches.some((m) => m.ask === 'open')
      )
        connected++
      previousGroup = group ?? previousGroup
    }
    for (const m of askedTargets(t)) unexplored.delete(m.id)
    for (const l of lines) {
      if (l.kind === 'revealed') {
        if (l.volunteered && !seen.has(l.id)) unexplored.add(l.id)
        seen.add(l.id)
      }
      if (l.kind === 'deflected') seenDeflections.add(l.id)
    }
  }
  const efficiency = questions.length
    ? pct((useful - 0.5 * redundant) / questions.length)
    : 0
  const coherence = questions.length ? pct(connected / questions.length) : 0
  const events = evidence.flatMap((t) =>
    t.decision.events.map((e) => ({ ...e, turnId: t.id })),
  )
  const user = evidence.filter((t) => t.input !== 'opening' && responded(t))
  const has = (key: string) => events.some((e) => e.kind === key)
  const cueCount = events.filter((e) =>
    ['empathy', 'ignored_clue'].includes(e.kind),
  ).length
  const opened = user.findIndex((t) =>
    t.decision.events.some((e) => e.kind === 'open_question'),
  )
  // 5: introduced themselves and checked who the patient is. 3: introduced
  // themselves only. The turn shown is the one where the introduction was made.
  const said = user.map((t) => t.question)
  const introduced = has('introduction')
    ? 'full'
    : studentOpening(patientCase, said) === 'none'
      ? 'none'
      : 'self'
  const selfTurn = user.find(
    (_, i) => studentOpening(patientCase, said.slice(0, i + 1)) !== 'none',
  )
  const summarised = user
    .slice(-2)
    .some((t) => t.decision.events.some((e) => e.kind === 'summary'))
  const dimensions = [
    {
      name: 'Opening',
      score: { full: 5, self: 3, none: 1 }[introduced],
      evidence: has('introduction')
        ? events.filter((e) => e.kind === 'introduction').map((e) => e.turnId)
        : selfTurn
          ? [selfTurn.id]
          : [],
    },
    {
      name: 'Lay language',
      score: user.length
        ? Math.max(1, 5 - events.filter((e) => e.kind === 'jargon').length * 2)
        : 1,
      evidence: events.filter((e) => e.kind === 'jargon').map((e) => e.turnId),
    },
    {
      name: 'Open to focused questions',
      score:
        opened < 0
          ? 1
          : user
                .slice(opened + 1)
                .some((t) =>
                  t.decision.matches.some(
                    (m) => m.ask === 'direct' || m.ask === 'specific',
                  ),
                )
            ? 5
            : 3,
      evidence: opened < 0 ? [] : [user[opened].id],
    },
    // A summary always counts. Its absence only counts once the interview
    // was long enough to expect one.
    ...(summarised || user.length >= SHORT_INTERVIEW_TURNS
      ? [
          {
            name: 'Closing summary',
            score: summarised ? 5 : 1,
            evidence: events
              .filter((e) => e.kind === 'summary')
              .map((e) => e.turnId),
          },
        ]
      : []),
    ...(cueCount
      ? [
          {
            name: 'Responding to emotional clues',
            score:
              1 +
              (4 * events.filter((e) => e.kind === 'empathy').length) /
                cueCount,
            evidence: events
              .filter((e) => ['empathy', 'ignored_clue'].includes(e.kind))
              .map((e) => e.turnId),
          },
        ]
      : []),
  ]
  const communication = pct(
    dimensions.reduce((s, d) => s + d.score - 1, 0) / (4 * dimensions.length),
  )
  const timeline = evidence.map((t) => ({
    id: t.id,
    ...spokenWords(t),
    input: t.input,
    say: t.deliveredAt !== null ? t.say : null,
    createdAt: t.createdAt,
    deliveredAt: t.deliveredAt,
    rapport: t.decision.rapportAfter,
    events: t.decision.events,
    factIds:
      t.deliveredAt === null
        ? []
        : t.decision.lines
            .filter((l) => l.kind === 'revealed')
            .map((l) => l.id),
  }))
  const criticalTimes = facts.flatMap((f) =>
    f.critical && f.revealedAt !== null ? [f.revealedAt] : [],
  )
  const hpi = facts.filter((f) => f.category === 'hpi')
  const metrics = {
    // Every question the student asked. Efficiency only counts the scored ones.
    questions: everyQuestion.length,
    scoredQuestions: questions.length,
    useful,
    redundant,
    durationSeconds: Math.max(0, (endedAt - startedAt) / 1000),
    firstCriticalSeconds: criticalTimes.length
      ? (Math.min(...criticalTimes) - startedAt) / 1000
      : null,
    fullHpiSeconds:
      hpi.length && hpi.every((f) => f.revealedAt !== null)
        ? (Math.max(...hpi.map((f) => f.revealedAt!)) - startedAt) / 1000
        : null,
  }
  const advice = facts
    .filter((f) => f.credit < 1)
    .sort((a, b) => b.weight * (1 - b.credit) - a.weight * (1 - a.credit))
    .slice(0, 3)
    .map((f) => f.hint)
  return {
    ...(audited
      ? { speechReview: { provisional: issues.length > 0, issues } }
      : {}),
    coverage,
    disclosureCoverage,
    untimedCoverage,
    unresolvedCritical,
    coherence,
    communication,
    efficiency,
    overall: Math.round(
      0.7 * coverage + 0.2 * communication + 0.1 * efficiency,
    ),
    diagnosis: patientCase.true_diagnosis,
    criticalMisses,
    facts,
    alsoFound,
    scope: {
      length: scope?.length ?? ('full' as const),
      findings: facts.length,
      // How many findings a full History ring stands for, and how many of
      // those places the student filled.
      target,
      targetFound,
      timeBudgetS,
    },
    timeline,
    advice,
    groups,
    dimensions,
    metrics,
  }
}
export type Debrief = ReturnType<typeof evaluate>
