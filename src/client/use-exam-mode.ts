'use client'
import { useCallback, useSyncExternalStore } from 'react'

// Exam mode switches the coach hints off. It stays on this device.
export const EXAM_KEY = 'rounds.exam.v1'

const listeners = new Set<() => void>()

function read() {
  try {
    return localStorage.getItem(EXAM_KEY) === '1'
  } catch {
    return false
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  const onStorage = (e: StorageEvent) => {
    if (e.key === EXAM_KEY || e.key === null) fn()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', onStorage)
  }
}

export function useExamMode() {
  const exam = useSyncExternalStore(subscribe, read, () => false)
  const setExam = useCallback((on: boolean) => {
    try {
      if (on) localStorage.setItem(EXAM_KEY, '1')
      else localStorage.removeItem(EXAM_KEY)
    } catch {}
    listeners.forEach((fn) => fn())
  }, [])
  return { exam, setExam }
}
