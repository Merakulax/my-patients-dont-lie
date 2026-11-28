'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type MicState = 'idle' | 'testing' | 'denied'

// Quiet speech has an RMS around 0.05 to 0.1; this maps it to a visible bar.
const FULL_SCALE_RMS = 0.3

// Root mean square of time-domain samples, mapped to 0..1.
export function rmsLevel(samples: ArrayLike<number>) {
  if (samples.length === 0) return 0
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  const rms = Math.sqrt(sum / samples.length)
  return Math.min(1, rms / FULL_SCALE_RMS)
}

// Rises at once, falls slowly, so the bar does not flicker.
export function smoothLevel(previous: number, next: number) {
  return next >= previous ? next : previous * 0.8 + next * 0.2
}

export function playTestTone() {
  if (typeof AudioContext === 'undefined') return
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const t = ctx.currentTime
  osc.frequency.value = 440
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(0.1, t + 0.05)
  gain.gain.setValueAtTime(0.1, t + 0.35)
  gain.gain.linearRampToValueAtTime(0, t + 0.4)
  osc.connect(gain).connect(ctx.destination)
  osc.onended = () => void ctx.close().catch(() => {})
  // If resume is refused the tone never ends, so close the context here.
  ctx.resume().catch(() => void ctx.close().catch(() => {}))
  osc.start(t)
  osc.stop(t + 0.4)
}

export function useMicLevel() {
  const [state, setState] = useState<MicState>('idle')
  const [level, setLevel] = useState(0)
  const parts = useRef<{
    stream: MediaStream
    ctx: AudioContext
    timer: number
  } | null>(null)
  const attempt = useRef(0)
  const asking = useRef(false)

  const stop = useCallback(() => {
    attempt.current++
    const current = parts.current
    parts.current = null
    if (current) {
      window.clearInterval(current.timer)
      current.stream.getTracks().forEach((track) => track.stop())
      void current.ctx.close().catch(() => {})
    }
    setLevel(0)
    setState((previous) => (previous === 'testing' ? 'idle' : previous))
  }, [])

  const start = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    const mine = ++attempt.current
    let stream: MediaStream | null = null
    let ctx: AudioContext | null = null
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('No devices')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      asking.current = false
      if (mine !== attempt.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      ctx = new AudioContext()
      void ctx.resume()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      ctx.createMediaStreamSource(stream).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      let smooth = 0
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        smooth = smoothLevel(smooth, rmsLevel(samples))
        setLevel(smooth)
      }, 50)
      parts.current = { stream, ctx, timer }
      setState('testing')
    } catch {
      asking.current = false
      stream?.getTracks().forEach((track) => track.stop())
      void ctx?.close().catch(() => {})
      if (mine === attempt.current) {
        setLevel(0)
        setState('denied')
      }
    }
  }, [])

  const toggle = useCallback(() => {
    if (parts.current) stop()
    else void start()
  }, [start, stop])

  useEffect(() => stop, [stop])
  return { state, level, toggle, stop }
}
