'use client'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { Mode, Snapshot } from '../shared/session'
import { createVoice, type MicMode, type Voice } from './voice'
import type { MicCheck } from './crowded-room'
import type { Caption, PatientSpeech } from './captions'

const api = '/api/sessions'
type Phase = 'idle' | 'connecting' | 'active' | 'ending' | 'ended'
type Activity = 'listening' | 'thinking' | 'speaking' | 'student'
const storageKey = 'rounds.interview'
async function request<T>(url: string, data?: object): Promise<T> {
  const res = await fetch(
    url,
    data === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
          cache: 'no-store',
        },
  )
  const value = await res.json()
  if (!res.ok)
    throw new RequestError(
      value.error || 'Could not reach the interview server.',
      res.status,
    )
  return value
}
class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
const endRetryPauses = [300, 900]
// The server refused the request itself (400, 403, 404), so sending it again cannot help.
const worthRetrying = (e: unknown) =>
  !(e instanceof RequestError) || e.status >= 500 || e.status === 429
const message = (e: unknown) =>
  e instanceof Error ? e.message : 'The interview connection failed.'
export function useInterview() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [session, setSession] = useState<Snapshot | null>(null)
  const [activity, setActivity] = useState<Activity>('listening')
  const [error, setError] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)
  const [micCheck, setMicCheck] = useState<MicCheck>(null)
  const [manualMic, setManualMic] = useState(false)
  const [busy, setBusy] = useState(false)
  const [captions, setCaptions] = useState(() => new Map<string, Caption>())
  const [patientCaption, setPatientCaption] = useState<PatientSpeech | null>(
    null,
  )
  const id = useRef<string | null>(null)
  const voice = useRef<Voice | null>(null)
  const generation = useRef(0)
  const locked = useRef(false)
  const sending = useRef(false)
  const refreshVersion = useRef(0)
  const latestRendered = useRef(0)
  const endPending = useRef(false)
  const endBody = useRef<object | null>(null)
  const [endFailed, setEndFailed] = useState(false)
  const [endRetryable, setEndRetryable] = useState(true)
  const displayed = useRef(new Set<string>())
  const acked = useRef(new Set<string>())
  const ackTasks = useRef(new Map<string, Promise<void>>())
  const listeners = useRef(new Set<(event: unknown) => void>())
  const debug = useRef({
    subscribe: (fn: (event: unknown) => void) => {
      listeners.current.add(fn)
      return () => void listeners.current.delete(fn)
    },
    stats: () => voice.current?.stats() ?? null,
    connectionState: () => voice.current?.connectionState() ?? null,
  }).current
  const endpoint = (key: string, action: string) =>
    api + '/' + key + (action ? '/' + action : '')
  const refresh = useCallback(async () => {
    const key = id.current
    const version = generation.current
    const seq = ++refreshVersion.current
    if (!key || endPending.current) return
    try {
      const data = await request<Snapshot>(endpoint(key, ''))
      if (
        key !== id.current ||
        version !== generation.current ||
        seq < latestRendered.current ||
        endPending.current
      )
        return
      latestRendered.current = seq
      setSession(data)
      if (data.endedAt) {
        setPhase('ended')
        voice.current?.close()
      }
      if (data.voiceError) setError(data.voiceError)
    } catch (e) {
      if (
        id.current === key &&
        version === generation.current &&
        !endPending.current
      )
        setError(message(e))
    }
  }, [])
  useEffect(() => {
    let mounted = true
    const key = sessionStorage.getItem(storageKey)
    if (key && !id.current) {
      void request<Snapshot>(endpoint(key, ''))
        .then((data) => {
          if (!mounted || id.current || locked.current) return
          id.current = key
          setSession(data)
          setPhase(data.endedAt ? 'ended' : 'active')
          if (!data.endedAt && data.mode === 'voice')
            setError(
              'The voice call closed when the page reloaded. End this session to review your interview.',
            )
        })
        .catch(() => sessionStorage.removeItem(storageKey))
    }
    const leave = () => {
      const call = voice.current
      if (id.current && call) {
        const details = JSON.stringify({
          playback: call.lastPlayback(),
          inputItemId: call.pendingInputItem(),
        })
        navigator.sendBeacon(
          endpoint(id.current, 'end'),
          new Blob([details], { type: 'application/json' }),
        )
        call.close()
      }
    }
    window.addEventListener('pagehide', leave)
    return () => {
      mounted = false
      window.removeEventListener('pagehide', leave)
      voice.current?.close()
    }
  }, [])
  useEffect(() => {
    if (phase !== 'active' || session?.mode !== 'voice') return
    const timer = setInterval(refresh, 850)
    return () => clearInterval(timer)
  }, [phase, session?.mode, refresh])
  // Confirm the text in the same commit that adds the answer to the transcript.
  useLayoutEffect(() => {
    if (phase !== 'active' || session?.mode !== 'text') return
    const key = session.id
    for (const t of session.turns) {
      if (t.text && (t.status === 'pending' || t.status === 'delivered'))
        displayed.current.add(t.id)
      if (
        t.status !== 'pending' ||
        !t.text ||
        acked.current.has(t.id) ||
        ackTasks.current.has(t.id)
      )
        continue
      const version = generation.current
      const task = request<Snapshot>(endpoint(key, 'display'), { id: t.id })
        .then((confirmed) => {
          acked.current.add(t.id)
          // The answer carries the session after the confirmation, so the name plate can follow at once.
          if (
            id.current === key &&
            version === generation.current &&
            !endPending.current
          ) {
            latestRendered.current = ++refreshVersion.current
            setSession(confirmed)
          }
        })
        .catch((e) => {
          setError(message(e))
        })
        .finally(() => {
          ackTasks.current.delete(t.id)
        })
      ackTasks.current.set(t.id, task)
    }
  }, [phase, session])
  async function start(mode: Mode, micMode: MicMode = 'hold') {
    if (locked.current || id.current) return
    locked.current = true
    const version = ++generation.current
    setCaptions(new Map())
    setPatientCaption(null)
    setPhase('connecting')
    setActivity('listening')
    setError(null)
    setMuted(false)
    setMicCheck(null)
    setManualMic(false)
    let key: string | undefined
    try {
      const first = await request<Snapshot>(api, { mode })
      key = first.id
      if (generation.current !== version) {
        await request(endpoint(key, 'end'), {})
        return
      }
      id.current = key
      setSession(first)
      if (mode === 'voice') {
        const target = key
        if (
          typeof RTCPeerConnection === 'undefined' ||
          typeof AudioContext === 'undefined'
        )
          throw new Error(
            'This browser cannot start a voice call. Open a current browser or choose text practice.',
          )
        const connection = createVoice({
          manualMic: () => {
            if (generation.current === version) {
              setManualMic(true)
              setMuted(true)
            }
          },
          micCheck: (step) => {
            if (generation.current === version) setMicCheck(step)
          },
          activity: setActivity,
          caption: (update) => {
            if (
              (generation.current === version || endPending.current) &&
              id.current === target
            )
              setCaptions((previous) =>
                new Map(previous).set(update.id, update),
              )
          },
          patientCaption: (text, turnId) => {
            if (generation.current === version && id.current === target)
              setPatientCaption(text === null ? null : { text, turnId })
          },
          error: setError,
          refresh,
          event: (e) => listeners.current.forEach((fn) => fn(e)),
          post: (action, data) => request(endpoint(target, action), data),
        })
        voice.current = connection
        await connection.start(micMode)
      }
      if (generation.current !== version) return
      sessionStorage.setItem(storageKey, key)
      setPhase('active')
      void refresh()
    } catch (e) {
      if (generation.current !== version) return
      voice.current?.close()
      voice.current = null
      if (key) await request(endpoint(key, 'end'), {}).catch(() => {})
      id.current = null
      setSession(null)
      setCaptions(new Map())
      setPatientCaption(null)
      setPhase('idle')
      setError(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Microphone access was denied. Allow the microphone in your browser or choose text practice.'
          : e instanceof DOMException && e.name === 'NotFoundError'
            ? 'No microphone was found. Connect one or choose text practice.'
            : message(e),
      )
    } finally {
      if (generation.current === version) locked.current = false
    }
  }
  async function send(text: string) {
    const key = id.current
    if (!key || !text.trim() || phase !== 'active' || sending.current) return
    setError(null)
    const version = generation.current
    sending.current = true
    setBusy(true)
    try {
      if (session?.mode === 'voice') {
        if (!voice.current)
          throw new Error(
            'Voice disconnected. End this interview and start another.',
          )
        voice.current.submit(text.trim())
      } else {
        await Promise.allSettled([...ackTasks.current.values()])
        const next = await request<Snapshot>(endpoint(key, 'turn'), {
          displayed: Array.from(displayed.current),
          id: crypto.randomUUID(),
          text: text.trim(),
        })
        if (
          id.current === key &&
          version === generation.current &&
          !endPending.current
        ) {
          latestRendered.current = ++refreshVersion.current
          setSession(next)
        }
      }
    } catch (e) {
      setError(message(e))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  async function end() {
    const key = id.current
    if (!key || endPending.current) return
    ++generation.current
    endPending.current = true
    setPhase('ending')
    setEndFailed(false)
    setError(null)
    const call = voice.current
    // A retry sends the same details; the microphone is already stopped.
    if (!endBody.current) {
      const playback = call?.lastPlayback()
      const inputItemId = call?.pendingInputItem()
      // Stop microphone and speaker immediately. The open data channel can still deliver final captions.
      call?.finishInput()
      endBody.current = {
        playback,
        inputItemId: inputItemId ?? call?.pendingInputItem(),
        displayed: Array.from(displayed.current),
      }
    }
    try {
      await Promise.allSettled([...ackTasks.current.values()])
      let next: Snapshot | undefined
      for (let attempt = 0; !next; attempt++) {
        try {
          next = await request<Snapshot>(endpoint(key, 'end'), endBody.current)
        } catch (e) {
          if (attempt === endRetryPauses.length || !worthRetrying(e)) throw e
          await new Promise((resolve) =>
            setTimeout(resolve, endRetryPauses[attempt]),
          )
        }
      }
      endBody.current = null
      latestRendered.current = ++refreshVersion.current
      setSession(next)
      setPhase('ended')
      sessionStorage.setItem(storageKey, key)
    } catch (e) {
      // Stay in the ending phase: the microphone is stopped, so the call is not live.
      setError(message(e))
      setEndRetryable(worthRetrying(e))
      setEndFailed(true)
    } finally {
      call?.close()
      if (voice.current === call) voice.current = null
      locked.current = false
      endPending.current = false
    }
  }
  function reset() {
    // A failed End is the one unfinished state the student may leave, without saving.
    if (phase !== 'ended' && phase !== 'idle' && !endFailed) return
    ++generation.current
    ++refreshVersion.current
    id.current = null
    voice.current?.close()
    voice.current = null
    displayed.current.clear()
    acked.current.clear()
    ackTasks.current.clear()
    endBody.current = null
    setEndFailed(false)
    sessionStorage.removeItem(storageKey)
    setPhase('idle')
    setCaptions(new Map())
    setPatientCaption(null)
    setSession(null)
    setError(null)
    setBusy(false)
  }
  function toggleMute() {
    const next = !muted
    voice.current?.mute(next)
    setMuted(next)
  }
  const holdMic = useCallback((held: boolean) => {
    if (voice.current?.hold(held)) setMuted(!held)
  }, [])
  return {
    phase,
    micCheck,
    manualMic,
    holdMic,
    switchToHoldToSpeak: () => voice.current?.switchToHoldToSpeak(),
    switchToHandsFree: async () => {
      const connection = voice.current
      if (!(await connection?.switchToHandsFree())) return
      if (voice.current !== connection) return
      setManualMic(false)
      setMuted(false)
    },
    session,
    captions,
    patientCaption,
    activity,
    error,
    muted,
    busy,
    endFailed,
    endRetryable,
    start,
    send,
    end,
    reset,
    toggleMute,
    debug,
  }
}
