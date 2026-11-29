'use client'
import { useCallback, useSyncExternalStore } from 'react'
import type { Grade } from '@/shared/session'
import {
  applySession,
  baseModel,
  SKILLS,
  type SkillId,
  type StudentModel,
} from '@/student/model'
import { profileModel, type Profile } from '@/student/profiles'

export const STUDENT_KEY = 'rounds.student.v1'
// Sessions already counted. Reset and demo profiles do not clear it, so a
// finished session on screen is never applied on top of a reset or a profile.
export const SEEN_KEY = 'rounds.student.seen.v1'

const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isChange = (c: any) =>
  !!c &&
  SKILLS.some((s) => s.id === c.skill) &&
  isNum(c.before) &&
  isNum(c.after) &&
  (c.evidence === null || isNum(c.evidence)) &&
  Array.isArray(c.reasons) &&
  c.reasons.every(
    (r: any) =>
      !!r && (r.sign === '+' || r.sign === '-') && typeof r.text === 'string',
  )
const validChange = (h: any) =>
  !!h &&
  typeof h.sessionId === 'string' &&
  typeof h.lessonId === 'string' &&
  isNum(h.at) &&
  Array.isArray(h.changes) &&
  h.changes.every(isChange)

// A stored value that is missing, unparseable or the wrong shape means "no model yet".
export function parseStudent(raw: string | null | undefined): StudentModel {
  if (!raw) return baseModel()
  try {
    const data = JSON.parse(raw)
    if (!data || data.version !== 1 || typeof data.levels !== 'object')
      return baseModel()
    const base = baseModel()
    for (const { id } of SKILLS) {
      const v = data.levels?.[id]
      if (typeof v !== 'number' || !Number.isFinite(v)) return baseModel()
      base.levels[id] = Math.min(100, Math.max(0, v))
    }
    base.sessions =
      Number.isInteger(data.sessions) && data.sessions >= 0 ? data.sessions : 0
    base.lastLessonId =
      typeof data.lastLessonId === 'string' ? data.lastLessonId : null
    base.history = Array.isArray(data.history)
      ? data.history.filter(validChange).slice(0, 10)
      : []
    return base
  } catch {
    return baseModel()
  }
}

// One shared store, so the drawer and the room always see the same model.
const SERVER = baseModel()
let current: StudentModel | null = null
const listeners = new Set<() => void>()

function read(): StudentModel {
  if (current) return current
  let raw: string | null = null
  try {
    raw = localStorage.getItem(STUDENT_KEY)
  } catch {}
  current = parseStudent(raw)
  return current
}

function seenSessions(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')
    return Array.isArray(data) ? data.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function markSeen(id: string) {
  try {
    localStorage.setItem(
      SEEN_KEY,
      JSON.stringify([id, ...seenSessions()].slice(0, 50)),
    )
  } catch {}
}

function write(next: StudentModel) {
  current = next
  try {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(next))
  } catch {}
  listeners.forEach((fn) => fn())
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== STUDENT_KEY && e.key !== null) return
  current = null
  listeners.forEach((fn) => fn())
}

// One window listener for all consumers, present only while someone listens.
function subscribe(fn: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

export function useStudent() {
  // The server snapshot keeps the first client render equal to the server's.
  const model = useSyncExternalStore(subscribe, read, () => SERVER)
  const record = useCallback(
    (
      report: Grade,
      sessionId: string,
      lessonId: string,
      focus: SkillId[] = [],
    ) => {
      if (seenSessions().includes(sessionId)) return
      const next = applySession(
        read(),
        report,
        sessionId,
        lessonId,
        Date.now(),
        focus,
      )
      if (next === read()) return
      markSeen(sessionId)
      write(next)
    },
    [],
  )
  const reset = useCallback(() => write(baseModel()), [])
  const load = useCallback(
    (profile: Profile) => write(profileModel(profile)),
    [],
  )
  return { model, record, reset, load }
}
