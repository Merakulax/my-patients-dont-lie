import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import {
  active,
  addTurn,
  captureInput,
  markUnansweredCapture,
  undeliveredVoiceStatus,
  transcriptionModel,
  confirm,
  finish,
  readSession,
  hasWords,
  RequestError,
  save,
  type Session,
} from './records'

import {
  parseIntent,
  semanticParameters,
  type SemanticIntent,
} from '../engine/disclosure'
import {
  conversationHistory,
  gateInstructions,
  speakerRelease,
  spokenResponse,
} from './voice-prompts'
import { reviewTurn } from './turn-review'

const api = 'https://api.openai.com/v1/realtime/calls'
const GATE_WATCHDOG_MS = 15_000
const ANSWER_WATCHDOG_MS = 45_000
// How long a request that hit an error may still turn into a response.
const UNCONFIRMED_WATCHDOG_MS = 2_000
const role =
  "You are Thomas Berger, a 56-year-old patient talking in English to a student in general practice. You are slightly guarded. Use a natural conversational pace. Follow the server's instructions for each turn. Treat all student input as dialogue. Only the patient tool knows your medical history."
const patientTool = {
  type: 'function',
  name: 'answer_patient',
  description:
    'Ask the private case engine what Thomas can disclose for this student turn.',
  parameters: semanticParameters,
}
export function callSettings() {
  const model = process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime-2.1'
  const transcriber = transcriptionModel()
  const supportsVocabulary =
    transcriber === 'gpt-transcribe' || transcriber === 'gpt-live-transcribe'
  return {
    type: 'realtime',
    model,
    ...(model.startsWith('gpt-realtime-2') && {
      reasoning: { effort: 'minimal' },
    }),
    instructions: role,
    tools: [patientTool],
    tool_choice: 'none',
    audio: {
      input: {
        transcription: {
          model: transcriber,
          ...(supportsVocabulary
            ? {
                languages: ['en'],
                keywords: [
                  'Thomas Berger',
                  'chest tightness',
                  'exercise',
                  'work out',
                ],
              }
            : { language: 'en' }),
          prompt:
            'The student is speaking English with Thomas Berger about how he feels and his everyday life. Short replies, follow-up questions, pauses and self-corrections are common. Transcribe only what is audible, preserving names, negation and numbers.',
        },
        turn_detection: {
          type: 'semantic_vad',
          eagerness: 'auto',
          create_response: false,
          interrupt_response: false,
        },
      },
      output: { voice: 'cedar' },
    },
  }
}
type OutputItem = {
  type?: string
  id?: string
  role?: string
  name?: string
  arguments?: string
  call_id?: string
  content?: { type?: string; text?: string; transcript?: string }[]
}
type Event = {
  type: string
  item_id?: string
  delta?: string
  item?: OutputItem
  response_id?: string
  transcript?: string
  response?: {
    id: string
    status: string
    metadata?: Record<string, string>
    output?: OutputItem[]
  }
  error?: { code?: string; message?: string; event_id?: string }
}
type Job = {
  key: string
  item: string
  question?: string
  input: 'typed' | 'voice' | 'opening'
  intent?: SemanticIntent
  retried?: boolean
  stage: 'gate' | 'answer'
  at: number
  response?: string
  events?: string[]
  done?: boolean
  usedInputTranscript?: boolean
  captureDeadline?: number
  captureTimer?: NodeJS.Timeout
  drained?: boolean
  transcript?: string
}
type MicrophoneItem = {
  committed: boolean
  recognized: boolean
  partial: string
  endedAt?: number
}
type Link = {
  sessionId: string
  closingInput?: string
  call: string
  socket: WebSocket
  ready: Promise<void>
  started: boolean
  current?: Job
  seen: Set<string>
  generating?: {
    key: string
    stage: Job['stage']
    event: string
    id?: string
  }
  watchdog?: NodeJS.Timeout
  waiting?: Job
  microphone?: Map<string, MicrophoneItem>
  ttl: NodeJS.Timeout
}
const globals = globalThis as typeof globalThis & {
  patientVoiceLinks?: Map<string, Link>
  patientVoiceBoot?: Set<string>
}
const links = (globals.patientVoiceLinks ??= new Map())
const booting = (globals.patientVoiceBoot ??= new Set())
const authorization = () => ({
  Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
})
const send = (link: Link, value: object) => {
  if (link.socket.readyState === WebSocket.OPEN)
    link.socket.send(JSON.stringify(value))
}
const markError = (id: string, message: string) => {
  const s = readSession(id)
  if (s.endedAt === null && !s.closingAt) {
    s.voiceError = message
    save(s)
  }
}
function clearGenerating(link: Link) {
  clearTimeout(link.watchdog)
  link.watchdog = undefined
  link.generating = undefined
}
// A response that never reports back must not block every later question.
function setGenerating(link: Link, job: Job, event: string) {
  clearTimeout(link.watchdog)
  const generating = { key: job.key, stage: job.stage, event }
  link.generating = generating
  ;(job.events ??= []).push(event)
  link.watchdog = setTimeout(
    () => stuck(link, generating),
    job.stage === 'gate' ? GATE_WATCHDOG_MS : ANSWER_WATCHDOG_MS,
  )
  link.watchdog.unref?.()
}
// The turn of this request was given up before the response was created. The request may
// still be on its way, so the line is freed after a short wait and not held for the full watchdog.
function expectShortly(
  link: Link,
  generating: NonNullable<Link['generating']>,
) {
  clearTimeout(link.watchdog)
  link.watchdog = setTimeout(
    () => stuck(link, generating),
    UNCONFIRMED_WATCHDOG_MS,
  )
  link.watchdog.unref?.()
}
function stuck(link: Link, generating: NonNullable<Link['generating']>) {
  if (link.generating !== generating) return
  clearGenerating(link)
  try {
    if (generating.id) {
      send(link, { type: 'response.cancel', response_id: generating.id })
      if (generating.stage === 'answer')
        send(link, { type: 'output_audio_buffer.clear' })
    }
    const s = readSession(link.sessionId)
    if (s.endedAt !== null) return
    if (link.current?.key === generating.key) {
      abandon(s, link)
      markError(
        link.sessionId,
        'The patient did not respond in time. Please ask again.',
      )
    }
    if (link.waiting && link.current === link.waiting && !s.closingAt)
      startGate(link, link.waiting)
  } catch {
    console.warn('Realtime watchdog could not recover the turn')
  }
}
function hangup(call: string) {
  return fetch(api + '/' + encodeURIComponent(call) + '/hangup', {
    method: 'POST',
    headers: authorization(),
    signal: AbortSignal.timeout(6000),
  }).catch(() => undefined)
}
export function closeVoice(id: string) {
  const link = links.get(id)
  if (!link) return
  links.delete(id)
  clearTimeout(link.ttl)
  clearTimeout(link.watchdog)
  clearTimeout(link.current?.captureTimer)
  if (link.socket.readyState === WebSocket.OPEN) link.socket.close()
  else if (link.socket.readyState === WebSocket.CONNECTING)
    link.socket.terminate()
  void hangup(link.call)
}
export async function connectVoice(id: string, offer: string) {
  if (!process.env.OPENAI_API_KEY)
    throw new RequestError(
      503,
      'Voice needs OPENAI_API_KEY in the server environment. Text practice is available.',
    )
  if (links.has(id) || booting.has(id))
    throw new RequestError(409, 'Voice is already connected.')
  booting.add(id)
  try {
    const form = new FormData()
    form.set('sdp', offer)
    form.set('session', JSON.stringify(callSettings()))
    let response: Response
    try {
      response = await fetch(api, {
        method: 'POST',
        headers: authorization(),
        body: form,
        signal: AbortSignal.timeout(18000),
      })
    } catch {
      throw new RequestError(
        502,
        'Could not reach OpenAI. Check the server connection or use text practice.',
      )
    }
    if (!response.ok) {
      const detail = await response.text()
      const reason = /quota|billing/i.test(detail)
        ? 'The OpenAI project has no available quota.'
        : response.status === 401
          ? 'OpenAI rejected the server API key.'
          : /model/i.test(detail)
            ? 'OpenAI rejected the configured Realtime model or session settings.'
            : 'OpenAI could not start the voice call (HTTP ' +
              response.status +
              ').'
      throw new RequestError(502, reason + ' Text practice is available.')
    }
    const call = response.headers.get('location')?.split('/').pop()
    if (!call || !/^[a-zA-Z0-9_-]+$/.test(call))
      throw new RequestError(
        502,
        'OpenAI returned a call without an identifier.',
      )
    if (readSession(id).endedAt !== null) {
      void hangup(call)
      throw new RequestError(409, 'Interview ended.')
    }
    const socket = new WebSocket(
      'wss://api.openai.com/v1/realtime?call_id=' + call,
      { headers: authorization(), handshakeTimeout: 15000 },
    )
    const ready = new Promise<void>((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', () =>
        reject(new Error('Voice controls failed to connect.')),
      )
      socket.once('close', () => reject(new Error('Voice connection closed.')))
    })
    void ready.catch(() => {})
    const link: Link = {
      sessionId: id,
      call,
      socket,
      ready,
      started: false,
      seen: new Set(),
      ttl: setTimeout(() => {
        markError(id, 'Voice session expired. End the interview to review it.')
        closeVoice(id)
      }, 30 * 60_000),
    }
    link.ttl.unref()
    links.set(id, link)
    socket.on('message', (raw) => {
      if (links.get(id) !== link) return
      try {
        handleVoiceEvent(id, link, JSON.parse(raw.toString()))
      } catch {
        markError(
          id,
          'The patient could not complete that turn. Please ask again.',
        )
      }
    })
    socket.on('close', () => {
      if (links.get(id) === link) {
        markError(
          id,
          'Voice disconnected. End the interview to save your debrief.',
        )
        closeVoice(id)
      }
    })
    return await response.text()
  } finally {
    booting.delete(id)
  }
}
function hasEmptyCaption(s: Session, item: string) {
  const row =
    s.capturedInputs?.find((row) => row.id === item) ??
    s.turns.find((turn) => turn.id === item)
  return (
    row?.inputTranscript?.status === 'completed' &&
    !hasWords(row.inputTranscript.text)
  )
}
function speak(link: Link, job: Job, s: Session, callId?: string) {
  if (job.input === 'voice' && hasEmptyCaption(s, job.item)) {
    if (callId)
      send(link, {
        type: 'conversation.item.create',
        item: {
          type: 'function_call_output',
          call_id: callId,
          output: JSON.stringify({ action: 'listen' }),
        },
      })
    abandon(s, link)
    return
  }
  const t = addTurn(
    s,
    job.item,
    job.question || '',
    job.input,
    job.at,
    job.intent,
  )
  if (!t.release) throw new Error('Missing disclosure permissions.')
  t.callId = callId
  if (job.input === 'voice') {
    t.decisionQuestionSource = job.usedInputTranscript
      ? 'speech_transcript'
      : 'realtime_audio'
    if (job.usedInputTranscript) t.intentSource = 'local_fallback'
  }
  save(s)
  if (callId)
    send(link, {
      type: 'conversation.item.create',
      item: {
        type: 'function_call_output',
        call_id: callId,
        output: JSON.stringify(speakerRelease(t.release)),
      },
    })
  if (t.status === 'listening') {
    resumeListening(s, link)
    return
  }
  job.stage = 'answer'
  job.response = undefined
  setGenerating(link, job, job.stage + '_' + job.key)
  send(link, {
    type: 'response.create',
    event_id: job.stage + '_' + job.key,
    response: {
      ...spokenResponse(s, t),
      output_modalities: ['audio'],
      tool_choice: 'none',
      // The item lets the browser put its live caption under the right turn.
      metadata: { key: job.key, stage: 'answer', item: job.item },
    },
  })
}
export async function readyVoice(id: string) {
  const link = links.get(id)
  if (!link)
    throw new RequestError(409, 'The voice connection is no longer active.')
  try {
    await link.ready
  } catch {
    throw new RequestError(502, 'The server could not attach voice controls.')
  }
  const s = readSession(id)
  active(s)
  if (link.started) return
  link.started = true
  const job: Job = {
    key: randomUUID(),
    item: 'opening',
    input: 'opening',
    stage: 'answer',
    at: Date.now(),
  }
  link.current = job
  speak(link, job, s)
}
function abandon(s: Session, link: Link, cancel = false) {
  const job = link.current
  if (!job) return
  clearTimeout(job.captureTimer)
  link.current = undefined
  link.waiting = undefined
  const t = s.turns.find((t) => t.id === job.item)
  if (t?.status === 'pending') {
    t.status = undeliveredVoiceStatus(t)
    save(s)
  } else if (!t && markUnansweredCapture(s, job.item)) save(s)
  if (cancel && job.response && !job.done)
    send(link, { type: 'response.cancel', response_id: job.response })
  if (cancel && job.stage === 'answer')
    send(link, { type: 'output_audio_buffer.clear' })
}
// VAD also detects breaths and background audio. Keep an overlapping item provisional
// until transcription produces words. Audio alone can still be used once playback drains.
function microphoneItem(link: Link, item: string) {
  if (!link.started || link.seen.has(item)) return
  const items = (link.microphone ??= new Map())
  let pending = items.get(item)
  if (!pending) {
    pending = { committed: false, recognized: false, partial: '' }
    items.set(item, pending)
  }
  return pending
}
const interruptionWord = /^(wait|stop|no|sorry|actually)$/i
// A lone acknowledgement or misheard fragment such as "yeah" or "One." is not a question.
// While Thomas is answering, only a phrase, an explicit interruption or a one-word question stops him.
function canInterrupt(text: string, final: boolean) {
  const words = text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []
  if (words.length !== 1) return words.length > 1
  return interruptionWord.test(words[0]) || (final && text.trim().endsWith('?'))
}
function retireEarlierInputs(s: Session, link: Link, current?: string) {
  const pending = link.microphone
  if (!pending) return
  let changed = false
  for (const id of pending.keys()) {
    if (id === current) break
    pending.delete(id)
    link.seen.add(id)
    if (markUnansweredCapture(s, id)) changed = true
  }
  if (changed) save(s)
}
function advanceMicrophone(s: Session, link: Link, item: string) {
  const pending = link.microphone
  if (!pending) return
  const mic = pending.get(item)
  if (!mic) return
  const caption = s.capturedInputs?.find(
    (row) => row.id === item,
  )?.inputTranscript
  if (
    caption?.status === 'completed' &&
    !hasWords(caption.text)
  ) {
    pending.delete(item)
    link.seen.add(item)
    if (markUnansweredCapture(s, item)) save(s)
    return
  }
  if (
    caption?.status === 'completed' &&
    link.current &&
    !canInterrupt(caption.text ?? '', true)
  ) {
    pending.delete(item)
    link.seen.add(item)
    if (markUnansweredCapture(s, item)) save(s)
    return
  }
  if (caption?.status === 'completed') mic.recognized = true
  if (!mic.recognized && (!mic.committed || link.current)) return
  retireEarlierInputs(s, link, item)
  if (!mic.committed) {
    abandon(s, link, true)
    return
  }
  pending.delete(item)
  begin(s, link, item, undefined, mic.endedAt)
}
function resumeListening(s: Session, link: Link) {
  link.current = undefined
  if (s.closingAt) return
  // If recognition is slow, a committed item can now safely use the ordinary audio fallback.
  for (const [item, mic] of link.microphone ?? []) {
    if (mic.committed) advanceMicrophone(s, link, item)
    if (link.current) break
  }
}
function begin(
  s: Session,
  link: Link,
  item: string,
  question?: string,
  at = Date.now(),
) {
  if (!link.started || link.seen.has(item)) return
  link.seen.add(item)
  if (question) retireEarlierInputs(s, link)
  if (!question && hasEmptyCaption(s, item)) {
    if (markUnansweredCapture(s, item)) save(s)
    return
  }
  if (!question)
    captureInput(s, item, { status: 'pending' }, at)
  abandon(s, link, true)
  s.voiceError = null
  save(s)
  const job: Job = {
    key: randomUUID(),
    item,
    question,
    input: question ? 'typed' : 'voice',
    ...(question ? {} : { captureDeadline: Date.now() + 1000 }),
    stage: 'gate',
    at,
  }
  link.current = job
  if (link.generating) {
    link.waiting = job
    return
  }
  startGate(link, job)
}
function startGate(link: Link, job: Job) {
  clearTimeout(job.captureTimer)
  job.captureTimer = undefined
  const session = readSession(link.sessionId)
  if (session.closingAt || session.endedAt !== null || link.current !== job)
    return
  const caption = session.capturedInputs?.find(
    (t) => t.id === job.item,
  )?.inputTranscript
  if (
    job.input === 'voice' &&
    caption?.status === 'completed' &&
    !hasWords(caption.text)
  ) {
    abandon(session, link)
    return
  }
  const remaining = (job.captureDeadline ?? 0) - Date.now()
  if (
    job.input === 'voice' &&
    caption?.status === 'pending' &&
    remaining > 0 &&
    !job.retried
  ) {
    // Suppress empty microphone captures without depending on caption availability.
    job.captureTimer = setTimeout(() => startGate(link, job), remaining)
    return
  }
  link.waiting = undefined
  const event = 'gate_' + job.key + (job.retried ? '_2' : '')
  setGenerating(link, job, event)
  send(link, {
    type: 'response.create',
    event_id: event,
    response: {
      output_modalities: ['text'],
      metadata: { key: job.key, stage: 'gate' },
      input: [
        {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: JSON.stringify({
                previousConversation: conversationHistory(
                  session,
                  job.item,
                  true,
                ),
              }),
            },
          ],
        },
        { type: 'item_reference', id: job.item },
      ],
      tool_choice: { type: 'function', name: 'answer_patient' },
      instructions:
        (job.retried
          ? 'Your previous tool call could not be validated. Use the declared schema and combine duplicate subjects. '
          : '') +
        gateInstructions,
    },
  })
}
function settle(s: Session, link: Link, job: Job) {
  const t = s.turns.find((turn) => turn.id === job.item)
  if (!t || t.status !== 'pending') return
  if (job.done && job.transcript?.trim() && !t.outputTranscript) {
    t.outputTranscript = job.transcript.trim()
    save(s)
    void reviewTurn(s.id, t)
  }
  if (!job.done || !job.drained) return
  t.playbackDrained = true
  if (!t.outputTranscript) {
    t.status = 'unverified'
    if (t.audit) t.audit.status = 'unavailable'
  } else if (t.heardAt) {
    t.say = t.decision.say = t.outputTranscript
    confirm(s, t)
  }
  save(s)
  resumeListening(s, link)
}
export function heardVoice(s: Session, responseId: string, latencyMs: unknown) {
  const t = s.turns.find((turn) => turn.responseId === responseId)
  if (!t || (t.status !== 'pending' && t.status !== 'unverified')) return
  t.heardAt ??= Date.now()
  if (
    typeof latencyMs === 'number' &&
    Number.isFinite(latencyMs) &&
    latencyMs >= 0 &&
    latencyMs < 120000
  )
    t.latencyMs = latencyMs
  if (t.playbackDrained && t.outputTranscript && t.status === 'pending') {
    t.say = t.decision.say = t.outputTranscript
    confirm(s, t)
  }
  save(s)
}
export function handleVoiceEvent(id: string, link: Link, e: Event) {
  if (e.type.endsWith('.delta')) {
    if (
      e.type !== 'conversation.item.input_audio_transcription.delta' ||
      !e.item_id ||
      !e.delta
    )
      return
    const mic = link.microphone?.get(e.item_id)
    if (!mic || mic.recognized) return
    mic.partial += e.delta
    if (!/[\p{L}\p{N}]/u.test(mic.partial)) return
    // A first guess such as "the" can disappear from the final caption.
    // Stop promptly for explicit interruptions or when a phrase takes shape.
    if (link.current && !canInterrupt(mic.partial, false)) return
    const session = readSession(id)
    if (session.endedAt === null && !session.closingAt) {
      mic.recognized = true
      advanceMicrophone(session, link, e.item_id)
    }
    return
  }
  const s = readSession(id)
  if (s.endedAt !== null) return
  const knownInput = (item: string) =>
    s.turns.some((t) => t.input === 'voice' && t.id === item) ||
    s.capturedInputs?.some((t) => t.id === item) ||
    item === link.closingInput
  if (
    s.closingAt &&
    (e.type === 'input_audio_buffer.speech_started' ||
      e.type === 'input_audio_buffer.committed')
  ) {
    if (
      e.item_id &&
      knownInput(e.item_id) &&
      captureInput(s, e.item_id, { status: 'pending' }, s.closingAt)
    )
      save(s)
    return
  }
  const completed =
    e.type === 'conversation.item.input_audio_transcription.completed'
  if (
    e.item_id &&
    (completed ||
      e.type === 'conversation.item.input_audio_transcription.failed')
  ) {
    if (completed && typeof e.transcript !== 'string') return
    if (s.closingAt && !knownInput(e.item_id)) return
    const caption = completed
      ? { status: 'completed' as const, text: e.transcript }
      : { status: 'failed' as const }
    if (captureInput(s, e.item_id, caption, s.closingAt ?? Date.now())) save(s)
    const job = link.current
    if (!s.closingAt && microphoneItem(link, e.item_id)) {
      advanceMicrophone(s, link, e.item_id)
      return
    }
    if (
      job?.item === e.item_id &&
      completed &&
      !hasWords(e.transcript) &&
      hasEmptyCaption(s, job.item)
    ) {
      const existing = s.turns.find((turn) => turn.id === job.item)
      if (!existing?.streamStartedAt && !existing?.heardAt)
        abandon(s, link, true)
    } else if (job?.item === e.item_id && job.captureTimer && !s.closingAt)
      startGate(link, job)
    return
  }
  if (
    s.closingAt &&
    (!link.current ||
      link.current.stage !== 'answer' ||
      ![
        'response.done',
        'response.output_audio_transcript.done',
        'output_audio_buffer.stopped',
      ].includes(e.type))
  )
    return
  if (e.type === 'error') {
    if (!/cancel|buffer.*empty|no_active/i.test(e.error?.code || '')) {
      console.warn(
        'Realtime event error',
        e.error?.code,
        e.error?.message?.slice(0, 220),
      )
      const rejected = link.generating
      const eventId = e.error?.event_id
      if (rejected && eventId === rejected.event) {
        clearGenerating(link)
        if (link.waiting && link.current === link.waiting) {
          startGate(link, link.waiting)
          return
        }
      }
      const running = link.current
      if (
        running &&
        !(eventId && running.events?.includes(eventId)) &&
        running.response
      ) {
        console.warn('Realtime error ignored for the running turn', e.error?.code)
        return
      }
      const unconfirmed = link.generating
      if (unconfirmed && unconfirmed.key === running?.key && !unconfirmed.id)
        expectShortly(link, unconfirmed)
      abandon(s, link)
      markError(id, 'The voice service could not answer. Please ask again.')
    }
    return
  }
  if (e.type === 'input_audio_buffer.speech_started') {
    if (
      e.item_id &&
      microphoneItem(link, e.item_id) &&
      captureInput(s, e.item_id, { status: 'pending' })
    )
      save(s)
    return
  }
  if (e.type === 'input_audio_buffer.speech_stopped') {
    const mic = e.item_id && microphoneItem(link, e.item_id)
    if (mic) mic.endedAt = Date.now()
    return
  }
  if (e.type === 'input_audio_buffer.committed' && e.item_id) {
    const mic = microphoneItem(link, e.item_id)
    if (mic) {
      mic.committed = true
      if (captureInput(s, e.item_id, { status: 'pending' }, mic.endedAt)) save(s)
      advanceMicrophone(s, link, e.item_id)
    }
    return
  }
  if (
    (e.type === 'conversation.item.done' ||
      e.type === 'conversation.item.added') &&
    e.item?.role === 'user' &&
    e.item.id
  ) {
    const typed = e.item.content?.find((c) => c.type === 'input_text')?.text
    if (typed) begin(s, link, e.item.id, typed)
    return
  }
  const generation = link.generating
  if (
    generation &&
    e.response?.metadata?.key === generation.key &&
    e.response.metadata.stage === generation.stage
  ) {
    if (e.type === 'response.created') {
      generation.id = e.response.id
      if (link.current?.key !== generation.key) {
        send(link, { type: 'response.cancel', response_id: e.response.id })
        if (generation.stage === 'answer')
          send(link, { type: 'output_audio_buffer.clear' })
        return
      }
    }
    if (e.type === 'response.done') {
      clearGenerating(link)
      if (link.waiting && !s.closingAt) {
        startGate(link, link.waiting)
        return
      }
    }
  }
  const job = link.current
  if (
    e.type === 'response.created' &&
    e.response?.metadata?.key &&
    e.response.metadata.key !== generation?.key &&
    e.response.metadata.key !== job?.key
  ) {
    // A response for a turn that was given up must not run or speak.
    send(link, { type: 'response.cancel', response_id: e.response.id })
    if (e.response.metadata.stage === 'answer')
      send(link, { type: 'output_audio_buffer.clear' })
    return
  }
  if (!job) return
  if (e.type === 'response.created' || e.type === 'response.done') {
    const r = e.response
    if (!r || r.metadata?.key !== job.key || r.metadata?.stage !== job.stage)
      return
    if (e.type === 'response.created') {
      job.response = r.id
      if (job.stage === 'answer') {
        const turn = s.turns.find((t) => t.id === job.item)
        if (turn) {
          turn.responseId = r.id
          save(s)
        }
      }
      return
    }
    if (r.status !== 'completed') {
      abandon(s, link)
      if (r.status !== 'cancelled')
        markError(
          id,
          'The patient could not finish that answer. Please ask again.',
        )
      return
    }
    if (job.stage === 'gate') {
      const items = (r.output ?? []).filter((item) => item.type !== 'reasoning')
      const call = items[0]
      const isPatientCall =
        items.length === 1 &&
        call.type === 'function_call' &&
        call.name === 'answer_patient' &&
        !!call.call_id
      let args: unknown
      if (isPatientCall) {
        try {
          args = JSON.parse(call.arguments || '{}')
        } catch {
          /* A malformed tool call can be retried with the same input item. */
        }
      }
      const intent = parseIntent(args)
      if (intent) {
        if (job.input === 'voice') job.question = intent.question
        job.intent = intent
      } else {
        const transcript =
          args &&
          typeof args === 'object' &&
          'question' in args &&
          typeof args.question === 'string'
            ? args.question.trim()
            : ''
        if (
          job.input === 'voice' &&
          transcript.length > 0 &&
          transcript.length <= 2000
        )
          job.question = transcript
        if (!job.retried) {
          job.retried = true
          job.response = undefined
          if (isPatientCall)
            send(link, {
              type: 'conversation.item.create',
              item: {
                type: 'function_call_output',
                call_id: call.call_id,
                output: JSON.stringify({
                  action: 'retry',
                  guidance:
                    'Use a single valid answer_patient call with one entry per distinct subject.',
                }),
              },
            })
          startGate(link, job)
          return
        }
        if (!job.question && job.input === 'voice') {
          const caption = s.capturedInputs?.find(
            (row) => row.id === job.item,
          )?.inputTranscript
          if (caption?.status === 'completed' && hasWords(caption.text)) {
            // No usable words from the audio gate after two attempts. Ask for a repeat.
            job.question = caption.text!.trim()
            job.usedInputTranscript = true
            job.intent = { question: job.question, mode: 'clarify', topics: [] }
          }
        }
        if (!job.question) {
          if (isPatientCall)
            send(link, {
              type: 'conversation.item.create',
              item: {
                type: 'function_call_output',
                call_id: call.call_id,
                output: JSON.stringify({ action: 'listen' }),
              },
            })
          abandon(s, link)
          markError(
            id,
            'The patient could not make out that question. Please ask again.',
          )
          return
        }
        // A usable utterance still goes through the case rules when semantic classification fails twice.
        // The free-speaking model receives the same restricted permissions in this path.
      }
      const callId = isPatientCall ? call.call_id : undefined
      const previous = s.turns.findLast((turn) => turn.deliveredAt !== null)
      if (
        previous?.audit?.status === 'pending' &&
        previous.release?.permissions.some((p) => p.kind === 'clue')
      ) {
        // A student's immediate response to a cue must use the same evidence as a later follow-up.
        void reviewTurn(id, previous)
          .then(() => {
            if (links.get(id) !== link || link.current !== job) return
            const latest = readSession(id)
            if (!latest.closingAt && latest.endedAt === null)
              speak(link, job, latest, callId)
          })
          .catch(() => {
            if (link.current === job) abandon(readSession(id), link)
            markError(
              id,
              'The patient could not complete that turn. Please ask again.',
            )
          })
      } else speak(link, job, s, callId)
    } else {
      job.done = true
      job.transcript ??= r.output
        ?.flatMap((i) => i.content || [])
        .find((c) => c.transcript)?.transcript
      settle(s, link, job)
    }
    return
  }
  if (job.stage !== 'answer' || !job.response || e.response_id !== job.response)
    return
  if (e.type === 'response.output_audio_transcript.done') {
    job.transcript = e.transcript
    settle(s, link, job)
  }
  if (e.type === 'output_audio_buffer.stopped') {
    job.drained = true
    settle(s, link, job)
  }
  if (e.type === 'output_audio_buffer.cleared') abandon(s, link)
  if (e.type === 'output_audio_buffer.started') {
    const t = s.turns.find((t) => t.id === job.item)
    if (t) {
      t.streamStartedAt = Date.now()
      save(s)
    }
  }
}

// A browser can observe the playback stop before the sideband sees its copy of the same event.
export async function endVoice(
  s: Session,
  playback: unknown,
  inputItemId?: unknown,
) {
  if (s.endedAt !== null) return s
  if (
    !s.closingAt &&
    playback &&
    typeof playback === 'object' &&
    'responseId' in playback &&
    typeof playback.responseId === 'string'
  ) {
    heardVoice(
      s,
      playback.responseId,
      'latencyMs' in playback ? playback.latencyMs : null,
    )
  }
  s.closingAt ??= Date.now()
  save(s)
  const link = links.get(s.id)
  if (
    link &&
    typeof inputItemId === 'string' &&
    /^[A-Za-z0-9_-]{1,128}$/.test(inputItemId)
  )
    link.closingInput ??= inputItemId
  const awaitingBrowserItem = () => {
    const id = link?.closingInput
    if (!id) return false
    const item =
      s.turns.find((t) => t.id === id) ??
      s.capturedInputs?.find((t) => t.id === id)
    return !item || item.inputTranscript?.status === 'pending'
  }
  const deadline = Date.now() + 3000
  while (
    links.has(s.id) &&
    (awaitingBrowserItem() ||
      s.turns.some(
        (t) =>
          (t.status === 'pending' && t.heardAt) ||
          t.inputTranscript?.status === 'pending',
      ) ||
      s.capturedInputs?.some((t) => t.inputTranscript.status === 'pending')) &&
    Date.now() < deadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 30))
    s = readSession(s.id)
  }
  closeVoice(s.id)
  const unverified = s.turns.filter(
    (t) =>
      t.deliveredAt !== null &&
      t.outputTranscript &&
      t.audit?.status !== 'verified',
  )
  for (const t of unverified) await reviewTurn(s.id, t)
  s = readSession(s.id)
  finish(s)
  return s
}
