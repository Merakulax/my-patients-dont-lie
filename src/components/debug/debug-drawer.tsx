'use client'
import { Fragment, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import {
  interviewEnded,
  useDebug,
  type DebugSource,
  type DebugTurn,
} from '@/client/use-debug'
import { useStudent } from '@/client/use-student'
import { FORCE_HINT_EVENT } from '@/components/interview/coach-hint'
import type { Snapshot } from '@/shared/session'
import { SKILLS } from '@/student/model'
import { PROFILES } from '@/student/profiles'

export type DebugProps = {
  debug: DebugSource
  session: Snapshot | null
  phase: string
  activity: string
  muted: boolean
}

const dash = '-'
const fmt = (v: number | null | undefined, unit = '') =>
  v === null || v === undefined ? dash : v + unit
const clock = (ms: number) => (ms / 1000).toFixed(2) + 's'

export function Turn({ t, n }: { t: DebugTurn; n: number }) {
  const total =
    t.timings.latencyMs ??
    (t.timings.speechEnd !== null && t.timings.heard !== null
      ? t.timings.heard - t.timings.speechEnd
      : null)
  return (
    <li className="dbg-turn">
      <div className="dbg-q">
        <b>{n}</b> {t.inputTranscript || t.question || '(no question)'}
      </div>
      <div>
        mode {t.intent?.mode ?? dash} · topics{' '}
        {t.intent?.topics.length ? t.intent.topics.join(', ') : dash} ·{' '}
        {t.status}
      </div>
      <div>
        rapport {t.rapportBefore} {'->'} {t.rapportAfter}
        {t.events.length > 0 &&
          ' · ' + t.events.map((e) => JSON.stringify(e)).join(' ')}
      </div>
      {t.matches.map((m) => (
        <div key={m.id} className="dbg-row">
          match {m.id} ask={m.ask} p={m.probability} roll={m.roll}{' '}
          {m.unlocked ? 'unlocked' : 'locked'}
        </div>
      ))}
      {t.permissions.map((p) => (
        <div key={p.kind + ':' + p.id} className="dbg-row">
          <span className={'dbg-kind ' + p.kind}>{p.kind}</span> {p.id}
          {p.meaning ? ' - ' + p.meaning : ''}
        </div>
      ))}
      <div className="dbg-times">
        gate {fmt(t.timings.gateMs, ' ms')} · speak{' '}
        {fmt(t.timings.speakMs, ' ms')} · total {fmt(total, ' ms')}
      </div>
    </li>
  )
}

export default function DebugDrawer({
  debug,
  session,
  phase,
  activity,
  muted,
}: DebugProps) {
  const [open, setOpen] = useState(false)
  const voice = session?.mode === 'voice'
  const { events, turns, audio, connection } = useDebug(
    debug,
    session?.id,
    !!voice,
    open,
    interviewEnded(phase, session?.endedAt),
  )
  const { model, reset, load } = useStudent()
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  useEffect(() => () => clearTimeout(copiedTimer.current), [])
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  const state = {
    phase,
    activity,
    muted,
    connection: voice ? connection : null,
  }
  const start = session?.startedAt ?? 0
  async function copy() {
    const all = {
      state,
      events: events.map((e) => ({ ...e, sinceStartMs: e.at - start })),
      turns,
      audio: voice ? audio : null,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(all, null, 2))
      setCopied(true)
      clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(false), 1500)
    } catch {}
  }
  if (!open)
    return (
      <button className="dbg-open" onClick={() => setOpen(true)}>
        Debug
      </button>
    )
  return (
    <aside className="dbg" aria-label="Debug drawer">
      <header>
        <b>Debug</b>
        <button onClick={copy}>{copied ? 'Copied' : 'Copy as JSON'}</button>
        <button onClick={() => setOpen(false)} aria-label="Close debug drawer">
          <X size={14} />
        </button>
      </header>
      <section aria-label="State">
        <h2>State</h2>
        <dl>
          <dt>phase</dt>
          <dd>{phase}</dd>
          <dt>activity</dt>
          <dd>{activity}</dd>
          <dt>muted</dt>
          <dd>{String(muted)}</dd>
          <dt>webrtc</dt>
          <dd>{voice ? (connection ?? dash) : 'no call'}</dd>
        </dl>
      </section>
      <section aria-label="Student">
        <h2>Student</h2>
        <dl>
          {SKILLS.map((s) => (
            <Fragment key={s.id}>
              <dt>{s.name}</dt>
              <dd>{model.levels[s.id]}</dd>
            </Fragment>
          ))}
          <dt>Sessions</dt>
          <dd>{model.sessions}</dd>
        </dl>
        <div className="dbg-actions">
          <button onClick={reset}>Reset</button>
          {PROFILES.map((p) => (
            <button key={p.id} onClick={() => load(p)}>
              {p.name}
            </button>
          ))}
          <button
            disabled={phase !== 'active'}
            onClick={() => window.dispatchEvent(new Event(FORCE_HINT_EVENT))}
          >
            Show coach hint
          </button>
        </div>
      </section>
      <section aria-label="Events">
        <h2>Events ({events.length})</h2>
        {events.length === 0 ? (
          <p>{voice ? 'No events yet.' : 'No call, no events.'}</p>
        ) : (
          <ol className="dbg-events">
            {events.map((e) => (
              <li key={e.key}>
                <span>{clock(Math.max(0, e.at - start))}</span> {e.type}
                {e.count > 1 && <b> x{e.count}</b>}
                <em> {e.id ?? ''}</em>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section aria-label="Turns">
        <h2>Turns</h2>
        {!session ? (
          <p>No session.</p>
        ) : turns.state === 'off' ? (
          <p>Debug data is off on the server. Set ROUNDS_DEBUG=1.</p>
        ) : turns.state === 'error' ? (
          <p>{turns.message}</p>
        ) : turns.state === 'loading' ? (
          <p>Loading.</p>
        ) : (
          <ol className="dbg-turns">
            {turns.turns.map((t, i) => (
              <Turn key={t.id} t={t} n={i + 1} />
            ))}
          </ol>
        )}
      </section>
      <section aria-label="Audio">
        <h2>Audio</h2>
        {!voice ? (
          <p>No call</p>
        ) : !audio ? (
          <p>Waiting for statistics.</p>
        ) : (
          <dl>
            <dt>jitter</dt>
            <dd>{fmt(audio.jitterMs, ' ms')}</dd>
            <dt>packets lost</dt>
            <dd>{fmt(audio.packetsLost)}</dd>
            <dt>concealed samples</dt>
            <dd>{fmt(audio.concealedSamples)}</dd>
            <dt>concealment events</dt>
            <dd>{fmt(audio.concealmentEvents)}</dd>
            <dt>jitter buffer delay</dt>
            <dd>{fmt(audio.jitterBufferMs, ' ms')}</dd>
            <dt>round trip</dt>
            <dd>{fmt(audio.rttMs, ' ms')}</dd>
          </dl>
        )}
      </section>
    </aside>
  )
}
