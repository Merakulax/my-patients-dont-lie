import {
  randomBytes,
  randomUUID,
  createHash,
  timingSafeEqual,
} from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  createPatient,
  decide,
  defaultCaseId,
  loadCase,
  type HistoryTurn,
  type PatientCase,
} from '../engine'
import {
  decideVoice,
  type SemanticIntent,
  type Release,
} from '../engine/disclosure'
import { attentive, deliveredExpression } from '../engine/expression'
import { pendingAudit } from './speech-audit'
import type { SpeechAudit } from '../scoring/claims'
import { evaluate, quickScope } from '../scoring'
import { coachState } from '../student/hint'
import {
  buildQuiz,
  quizView,
  type HeardClue,
  type QuizState,
} from '../scoring/quiz'
import {
  hasWords,
  type InputTranscript,
  type Length,
  type Mode,
  type Snapshot,
  type VisibleTurn,
} from '../shared/session'

export { hasWords }

type CapturedInput = {
  unanswered?: true
  id: string
  createdAt: number
  inputTranscript: InputTranscript
}
export const transcriptionModel = () =>
  process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-transcribe'

export type Turn = Omit<HistoryTurn, 'release'> & {
  playbackDrained?: boolean
  release?: Release
  intent?: SemanticIntent
  decisionQuestionSource?: VisibleTurn['decisionQuestionSource']
  intentSource?: 'realtime' | 'local_fallback'
  audit?: SpeechAudit
  status: VisibleTurn['status']
  inputTranscript?: InputTranscript
  ignoredInput?: 'empty_transcript'
  outputTranscript?: string
  responseId?: string
  callId?: string
  streamStartedAt?: number
  heardAt?: number
  latencyMs?: number
  approvedAt?: number
}
export type Session = {
  version: 1
  id: string
  authHash: string
  // The id of the case in cases/ this session plays.
  profile: string
  state: ReturnType<typeof createPatient>
  mode: Mode
  // Sessions saved before quick cases have no length and are full ones.
  length?: Length
  startedAt: number
  endedAt: number | null
  closingAt?: number
  model?: string
  transcriptionModel?: string
  capturedInputs?: CapturedInput[]
  turns: Turn[]
  report: ReturnType<typeof evaluate> | null
  // Sessions that ended before the quiz existed have none and are offered one.
  quiz?: QuizState
  voiceError: string | null
}
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
const directory = () =>
  path.resolve(process.env.SESSION_DATA_DIR || '.data/sessions')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const file = (id: string) => path.join(directory(), id + '.json')

export const sessionCase = (s: Session) => loadCase(s.profile)
export function createSession(
  mode: Mode,
  length: Length = 'full',
  caseId: string = defaultCaseId(),
) {
  let patientCase
  try {
    patientCase = loadCase(caseId)
  } catch {
    throw new RequestError(400, 'This case is not available.')
  }
  if (length === 'quick' && !patientCase.quick)
    throw new RequestError(400, 'This case has no quick interview.')
  const token = randomBytes(32).toString('hex')
  const s: Session = {
    version: 1,
    id: randomUUID(),
    profile: patientCase.case_id,
    authHash: hash(token),
    mode,
    length,
    state: createPatient(randomUUID(), patientCase.case_id),
    startedAt: Date.now(),
    endedAt: null,
    turns: [],
    report: null,
    voiceError: null,
  }
  if (mode === 'voice') {
    s.model = process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1'
    s.transcriptionModel = transcriptionModel()
  }
  if (mode === 'text') addTurn(s, 'opening', '', 'opening')
  save(s)
  return { s, token }
}
export function save(s: Session) {
  mkdirSync(directory(), { recursive: true, mode: 0o700 })
  const tmp = file(s.id) + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 })
  renameSync(tmp, file(s.id))
}
export function readSession(id: string): Session {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id))
    throw new RequestError(404, 'Session not found.')
  try {
    return JSON.parse(readFileSync(file(id), 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new RequestError(404, 'Session not found.')
    throw error
  }
}
export function authorize(s: Session, token: string) {
  if (!timingSafeEqual(Buffer.from(s.authHash), Buffer.from(hash(token))))
    throw new RequestError(404, 'Session not found.')
}
export function active(s: Session) {
  if (s.endedAt !== null || s.closingAt !== undefined)
    throw new RequestError(409, 'This interview has ended.')
}
// Commits, ASR finals and the patient tool can arrive in different orders for the same item.
export function captureInput(
  s: Session,
  id: string,
  caption: InputTranscript,
  at = Date.now(),
) {
  if (s.endedAt !== null || s.mode !== 'voice') return false
  const row =
    s.turns.find((t) => t.id === id) ??
    s.capturedInputs?.find((t) => t.id === id)
  if (row) {
    if ('input' in row && row.input !== 'voice') return false
    const status = row.inputTranscript?.status
    if (
      status === 'completed' ||
      (status && (caption.status === 'pending' || caption.status === status))
    )
      return false
    row.inputTranscript = caption
    if ('input' in row && s.transcriptionModel) markEmptyInput(row)
  } else {
    const captured = (s.capturedInputs ??= [])
    if (s.turns.length + captured.length >= 400) return false
    captured.push({ id, createdAt: at, inputTranscript: caption })
  }
  return true
}

function emptyTranscript(caption?: InputTranscript) {
  return caption?.status === 'completed' && !hasWords(caption.text)
}

function markEmptyInput(turn: Turn) {
  if (turn.input !== 'voice' || !emptyTranscript(turn.inputTranscript)) return
  turn.ignoredInput = 'empty_transcript'
  if (turn.deliveredAt != null || undeliveredVoiceStatus(turn) !== 'no_speech')
    return
  turn.status = 'no_speech'
  turn.question = ''
  turn.say = ''
  turn.decision = {
    ...turn.decision,
    isQuestion: false,
    matches: [],
    events: [],
    lines: [],
    say: '',
    rapportAfter: turn.decision.rapportBefore,
  }
}

type UnfinishedVoiceTurn = Pick<
  Turn,
  'inputTranscript' | 'streamStartedAt' | 'heardAt' | 'playbackDrained'
>

// A recording of speech starting is separate from a patient response starting to play.
export function undeliveredVoiceStatus(
  t: UnfinishedVoiceTurn,
): VisibleTurn['status'] {
  if (t.playbackDrained || t.heardAt != null) return 'playback_unconfirmed'
  if (t.streamStartedAt != null) return 'interrupted'
  if (emptyTranscript(t.inputTranscript)) return 'no_speech'
  return 'unanswered'
}

export function markUnansweredCapture(s: Session, id: string): boolean {
  const captured = s.capturedInputs?.find((t) => t.id === id)
  if (!captured || captured.unanswered || s.endedAt !== null) return false
  captured.unanswered = true
  return true
}

function capturedTurns(s: Session): Turn[] {
  if (!s.capturedInputs?.length) return s.turns
  const unanswered = s.capturedInputs.map((entry): Turn => {
    const rapport =
      s.turns.findLast((t) => t.createdAt <= entry.createdAt)?.decision
        .rapportAfter ?? sessionCase(s).persona.rapport_start
    return {
      id: entry.id,
      createdAt: entry.createdAt,
      inputTranscript: entry.inputTranscript,
      ...(emptyTranscript(entry.inputTranscript) && {
        ignoredInput: 'empty_transcript' as const,
      }),
      input: 'voice',
      question: '',
      say: '',
      deliveredAt: null,
      status:
        s.closingAt ||
        entry.unanswered ||
        emptyTranscript(entry.inputTranscript)
          ? undeliveredVoiceStatus(entry)
          : 'pending',
      decision: {
        say: '',
        lines: [],
        matches: [],
        events: [],
        opening: false,
        isQuestion: false,
        emotion: 'neutral',
        seed: s.state.seed,
        rapportAfter: rapport,
        rapportBefore: rapport,
      },
    }
  })
  return [...s.turns, ...unanswered].sort((a, b) => a.createdAt - b.createdAt)
}
export function addTurn(
  s: Session,
  id: string,
  question: string,
  input: Turn['input'],
  at = Date.now(),
  intent?: SemanticIntent,
) {
  active(s)
  const existing = s.turns.find((t) => t.id === id)
  if (existing) return existing
  if (s.turns.length >= 400)
    throw new RequestError(409, 'End this interview to review your progress.')
  // Older records have the case on the session only.
  const state = s.state.caseId ? s.state : { ...s.state, caseId: s.profile }
  const voicePlan =
    s.mode === 'voice'
      ? decideVoice(state, question, s.turns, input === 'opening', intent)
      : undefined
  const decision = voicePlan
    ? { ...voicePlan.decision, say: '', lines: [] }
    : decide(state, question, s.turns, input === 'opening')
  const listening = voicePlan
    ? voicePlan.release.action === 'listen'
    : !decision.say
  const captured = s.capturedInputs?.find((t) => t.id === id)
  const turn: Turn = {
    id,
    question,
    input,
    decision,
    say: decision.say,
    createdAt: captured?.createdAt ?? at,
    approvedAt: Date.now(),
    ...(input === 'voice' &&
      s.transcriptionModel && {
        inputTranscript: captured?.inputTranscript ?? { status: 'pending' },
      }),
    deliveredAt: null,
    status: listening ? 'listening' : 'pending',
    ...(voicePlan && {
      release: voicePlan.release,
      intent,
      ...(input !== 'opening' && {
        intentSource: intent
          ? ('realtime' as const)
          : ('local_fallback' as const),
      }),
      ...(!listening && { audit: pendingAudit() }),
    }),
  }
  if (s.transcriptionModel) markEmptyInput(turn)
  if (captured) s.capturedInputs = s.capturedInputs?.filter((t) => t.id !== id)
  s.turns.push(turn)
  return turn
}
export function confirm(s: Session, turn: Turn) {
  if (s.endedAt !== null || turn.status !== 'pending') return
  turn.status = 'delivered'
  turn.deliveredAt = turn.heardAt ?? Date.now()
}
export function finish(s: Session) {
  if (s.endedAt !== null) return
  s.endedAt = s.closingAt ?? Date.now()
  s.turns = capturedTurns(s)
  delete s.capturedInputs
  for (const t of s.turns) {
    if (t.status === 'pending' || t.status === 'unanswered') {
      t.status = s.mode === 'voice' ? undeliveredVoiceStatus(t) : 'interrupted'
    }
    if (t.inputTranscript?.status === 'pending')
      t.inputTranscript = { status: 'failed' }
  }
  const patientCase = sessionCase(s)
  s.report = evaluate(
    s.turns,
    s.startedAt,
    s.endedAt,
    s.length === 'quick' ? quickScope(patientCase) : undefined,
    patientCase,
  )
  save(s)
}
// The name plate and the transcript labels fill in only once a delivered turn has actually said the name or the age.
function disclosedIdentity(
  s: Session,
  patientCase: PatientCase,
): Snapshot['patient'] {
  const { name: fullName, age: fullAge } = patientCase.demographics
  const full = { name: fullName, age: fullAge }
  if (s.endedAt !== null) return full
  // The fact whose first part is the name and whose second part is the age.
  const identity = patientCase.topics.get('identity')
  let name = false
  let age = false
  for (const t of s.turns) {
    if (t.deliveredAt === null) continue
    if (s.mode === 'text') {
      if (
        t.decision.lines.some((l) => l.id === identity && l.kind === 'revealed')
      )
        name = age = true
    } else if (t.audit?.status === 'verified' && !t.audit.deviations.length) {
      for (const hit of t.audit.supported) {
        if (hit.id !== identity || !hit.quote.trim()) continue
        if (!t.say.includes(hit.quote)) continue
        if (hit.part === 0) name = true
        if (hit.part === 1) age = true
      }
    }
  }
  return { name: name ? full.name : null, age: age ? full.age : null }
}
// The cue lines the student actually received, in the order they came.
function heardClues(s: Session): HeardClue[] {
  return s.turns.flatMap((t) =>
    t.deliveredAt === null
      ? []
      : t.decision.lines
          .filter((l) => l.kind === 'clue')
          .map((l) => ({ factId: l.id, text: l.text })),
  )
}
export function quizQuestions(s: Session) {
  if (!s.report) return []
  return buildQuiz(s.report, sessionCase(s), s.id, heardClues(s), s.mode)
}
// Always as many choices as questions, even if a stored quiz was shorter.
const quizState = (s: Session, length: number): QuizState => ({
  status: s.quiz?.status ?? 'open',
  choices: Array.from({ length }, (_, i) => s.quiz?.choices[i] ?? null),
})
// Records one answer, or skips the rest. An answer is final once given.
export function answerQuiz(
  s: Session,
  data: { skip?: unknown; index?: unknown; choice?: unknown },
) {
  if (!s.report) throw new RequestError(409, 'End the interview first.')
  const questions = quizQuestions(s)
  const state = quizState(s, questions.length)
  if (state.status !== 'open')
    throw new RequestError(409, 'The quiz is already closed.')
  if (data.skip === true) {
    s.quiz = { ...state, status: 'skipped' }
  } else {
    const { index, choice } = data
    if (
      !Number.isInteger(index) ||
      (index as number) < 0 ||
      (index as number) >= questions.length
    )
      throw new RequestError(400, 'Unknown quiz question.')
    const question = questions[index as number]
    if (
      !Number.isInteger(choice) ||
      (choice as number) < 0 ||
      (choice as number) >= question.options.length
    )
      throw new RequestError(400, 'Unknown answer.')
    const choices = [...state.choices]
    if (choices[index as number] === null)
      choices[index as number] = choice as number
    s.quiz = {
      status: choices.every((c) => c !== null) ? 'done' : 'open',
      choices,
    }
  }
  save(s)
}
export function snapshot(s: Session): Snapshot {
  const patientCase = sessionCase(s)
  const questions = quizQuestions(s)
  let expression = attentive
  return {
    id: s.id,
    caseId: s.profile,
    mode: s.mode,
    length: s.length ?? 'full',
    patient: disclosedIdentity(s, patientCase),
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    report: s.report,
    ...(s.report && questions.length
      ? {
          quiz: quizView(s.report, questions, quizState(s, questions.length)),
        }
      : {}),
    voiceError: s.voiceError,
    ...(s.endedAt === null && {
      coach: coachState(
        s.turns,
        [...patientCase.byId.values()],
        s.length === 'quick'
          ? Set.prototype.has.bind(new Set(quickScope(patientCase).factIds))
          : undefined,
      ),
    }),
    turns: capturedTurns(s).map((t) => {
      expression = deliveredExpression(expression, t, patientCase)
      return {
        ...(t.inputTranscript && { inputTranscript: t.inputTranscript }),
        ...(t.decisionQuestionSource && {
          decisionQuestionSource: t.decisionQuestionSource,
        }),
        id: t.id,
        input: t.input,
        question: t.question,
        emotion: expression.emotion,
        createdAt: t.createdAt,
        // Old frozen reports used 'interrupted' even for captures without patient audio.
        status:
          s.mode === 'voice' &&
          (t.status === 'interrupted' || t.status === 'unanswered')
            ? undeliveredVoiceStatus(t)
            : t.status,
        deliveredAt: t.deliveredAt,
        text: s.mode === 'text' || t.status === 'delivered' ? t.say : '',
      }
    }),
  }
}
export function exportRecord(s: Session) {
  if (s.endedAt === null)
    throw new RequestError(409, 'End the interview to download its evidence.')
  const { authHash: _auth, ...record } = s
  const samples = s.turns
    .flatMap((t) =>
      t.input === 'voice' && t.latencyMs !== undefined ? [t.latencyMs] : [],
    )
    .sort((a, b) => a - b)
  return {
    ...record,
    length: s.length ?? 'full',
    gradingVersion:
      sessionCase(s).grading_id +
      (s.turns.some((t) => t.release) ? '-semantic-v2' : '-v1'),
    latency: {
      measurement:
        'Browser speech-stopped event to first non-silent patient playback sample',
      sampleCount: samples.length,
      medianMs: samples.length
        ? (samples[Math.floor((samples.length - 1) / 2)] +
            samples[Math.floor(samples.length / 2)]) /
          2
        : null,
      p90Ms: samples.length
        ? samples[Math.ceil(samples.length * 0.9) - 1]
        : null,
    },
    voiceQuestionSource: s.transcriptionModel
      ? 'inputTranscript contains speech recognition. question records the words used for the patient decision.'
      : 'Model interpretation of speech',
    audioStored: false,
    // The questions as this student saw them, with their answers and the bonus.
    ...(s.report && s.quiz
      ? {
          quizReview: quizView(
            s.report,
            quizQuestions(s),
            quizState(s, quizQuestions(s).length),
          ),
        }
      : {}),
  }
}
