'use client'
import { useEffect, useRef, useState } from 'react'

export type DebugEvent = {
  key: number
  at: number
  type: string
  id: string | null
  count: number
}
export type Audio = {
  jitterMs: number | null
  packetsLost: number | null
  concealedSamples: number | null
  concealmentEvents: number | null
  jitterBufferMs: number | null
  rttMs: number | null
}
export type DebugTurn = {
  id: string
  input: string
  status: string
  question: string
  inputTranscript: string | null
  intent: { mode: string; topics: string[] } | null
  emotion: string
  rapportBefore: number
  rapportAfter: number
  events: unknown[]
  matches: {
    id: string
    ask: string
    probability: number
    roll: number
    unlocked: boolean
  }[]
  permissions: { id: string; kind: string; meaning: string }[]
  timings: {
    gateMs: number | null
    speakMs: number | null
    latencyMs: number | null
    speechEnd: number | null
    heard: number | null
    delivered: number | null
  }
  [key: string]: unknown
}
export type Turns =
  | { state: 'loading' }
  | { state: 'off' }
  | { state: 'error'; message: string }
  | { state: 'ok'; turns: DebugTurn[] }

export const eventLimit = 200

type Row = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' && v ? v : null)

export function addEvent(
  list: DebugEvent[],
  raw: unknown,
  at: number,
  key: number,
): DebugEvent[] {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Row
  const type = text(e.type) ?? 'unknown'
  const id = text(e.item_id) ?? text(e.response_id)
  if (type.endsWith('.delta')) {
    const i = list.findIndex((x) => x.type === type && x.id === id)
    if (i >= 0) {
      const old = list[i]
      return [
        { ...old, at, count: old.count + 1 },
        ...list.slice(0, i),
        ...list.slice(i + 1),
      ]
    }
  }
  return [{ key, at, type, id, count: 1 }, ...list].slice(0, eventLimit)
}

const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? v : null
const ms = (v: unknown) => {
  const n = num(v)
  return n === null ? null : Math.round(n * 1000 * 10) / 10
}

export function audioStats(reports: Row[]): Audio {
  const inbound = reports.find(
    (r) => r.type === 'inbound-rtp' && (r.kind ?? r.mediaType) === 'audio',
  )
  const selected = reports.find(
    (r) => r.type === 'transport',
  )?.selectedCandidatePairId
  const pairs = reports.filter((r) => r.type === 'candidate-pair')
  const pair =
    pairs.find((r) => selected && r.id === selected) ??
    pairs.find((r) => r.selected === true) ??
    pairs.find((r) => r.state === 'succeeded' && r.nominated === true)
  const emitted = num(inbound?.jitterBufferEmittedCount)
  const delay = num(inbound?.jitterBufferDelay)
  return {
    jitterMs: ms(inbound?.jitter),
    packetsLost: num(inbound?.packetsLost),
    concealedSamples: num(inbound?.concealedSamples),
    concealmentEvents: num(inbound?.concealmentEvents),
    jitterBufferMs: emitted && delay !== null ? ms(delay / emitted) : null,
    rttMs: ms(pair?.currentRoundTripTime),
  }
}

// Live polling is pointless once the interview is over.
export const interviewEnded = (
  phase: string,
  endedAt: number | null | undefined,
) => phase === 'ended' || (endedAt !== null && endedAt !== undefined)

export type DebugSource = {
  subscribe: (fn: (event: unknown) => void) => () => void
  stats: () => Promise<RTCStatsReport> | null
  connectionState: () => string | null
}

export function useDebug(
  source: DebugSource,
  sessionId: string | undefined,
  voice: boolean,
  open: boolean,
  ended: boolean,
) {
  const [events, setEvents] = useState<DebugEvent[]>([])
  const [turns, setTurns] = useState<Turns>({ state: 'loading' })
  const [audio, setAudio] = useState<Audio | null>(null)
  const [connection, setConnection] = useState<string | null>(null)
  const counter = useRef(0)
  useEffect(() => {
    setEvents([])
    return source.subscribe((raw) =>
      setEvents((list) => addEvent(list, raw, Date.now(), ++counter.current)),
    )
  }, [source, sessionId])
  useEffect(() => {
    setTurns({ state: 'loading' })
  }, [open, sessionId])
  useEffect(() => {
    if (!open || !sessionId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const res = await fetch('/api/sessions/' + sessionId + '/debug', {
          cache: 'no-store',
        })
        if (stopped) return
        if (res.status === 404) return setTurns({ state: 'off' })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Request failed')
        setTurns({ state: 'ok', turns: data.turns })
      } catch (e) {
        if (stopped) return
        setTurns({
          state: 'error',
          message: e instanceof Error ? e.message : 'Request failed',
        })
      }
      // After the end, this one read is the final state; no more polling.
      if (!ended) timer = setTimeout(poll, 1000)
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [open, sessionId, source, ended])
  useEffect(() => {
    setAudio(null)
    setConnection(null)
  }, [open, voice, sessionId, source])
  useEffect(() => {
    // Once ended, keep the last audio stats and connection state on screen.
    if (!open || !voice || ended) return
    let stopped = false
    const read = async () => {
      setConnection(source.connectionState())
      try {
        const report = await source.stats()
        if (!stopped && report) setAudio(audioStats([...report.values()]))
      } catch {}
    }
    void read()
    const timer = setInterval(read, 1000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [open, voice, sessionId, source, ended])
  return { events, turns, audio, connection }
}
