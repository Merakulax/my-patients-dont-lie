'use client'
import { useCallback, useSyncExternalStore } from 'react'

// Exam mode switches the coach hints off. It stays on this device.
export const EXAM_KEY = 'rounds.exam.v1'

// One cached value, so the switch keeps working when storage is blocked.
let current: boolean | null = null
const listeners = new Set<() => void>()

function read() {
  if (current !== null) return current
  try {
    current = localStorage.getItem(EXAM_KEY) === '1'
  } catch {
    current = false
  }
  return current
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== EXAM_KEY && e.key !== null) return
  current = null
  listeners.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

export function useExamMode() {
  const exam = useSyncExternalStore(subscribe, read, () => false)
  const setExam = useCallback((on: boolean) => {
    current = on
    try {
      if (on) localStorage.setItem(EXAM_KEY, '1')
      else localStorage.removeItem(EXAM_KEY)
    } catch {}
    listeners.forEach((fn) => fn())
  }, [])
  return { exam, setExam }
}
