export type PatientCaption = {
  responseId: string
  text: string
  startedAt: number | null
  // The turn this reply answers, when the server names it.
  turnId?: string
} | null

type CaptionEvent = {
  type: string
  response_id?: string
  response?: { id?: string; metadata?: Record<string, string> | null }
  delta?: string
}

export const CAPTION_CHARS_PER_SECOND = 16

// Only a response whose audio starts is captioned. Text that arrives earlier is kept
// but stays hidden until then, so a tool-only response never shows anything.
// The newest response owns the caption: text that trickles in for an older one is dropped.
export function reduceCaption(
  state: PatientCaption,
  event: CaptionEvent,
  now: number,
): PatientCaption {
  if (event.type === 'response.created') {
    const created = event.response?.id
    if (!created) return state
    if (state?.responseId === created) return state
    const turnId = event.response?.metadata?.item
    return {
      responseId: created,
      text: '',
      startedAt: null,
      ...(turnId && { turnId }),
    }
  }
  const id = event.response_id
  if (!id) return state
  switch (event.type) {
    case 'response.output_audio_transcript.delta':
      if (!event.delta) return state
      if (!state) return { responseId: id, text: event.delta, startedAt: null }
      return state.responseId === id
        ? { ...state, text: state.text + event.delta }
        : state
    case 'output_audio_buffer.started':
      if (state?.responseId === id)
        return { ...state, startedAt: state.startedAt ?? now }
      return { responseId: id, text: '', startedAt: now }
    case 'output_audio_buffer.cleared':
      return state && state.responseId !== id ? state : null
    default:
      return state
  }
}

// The transcript is generated faster than the audio plays, so reveal it at speaking pace.
export function visibleCaption(state: PatientCaption, now: number): string {
  if (!state || state.startedAt === null) return ''
  const limit = Math.floor(
    (Math.max(0, now - state.startedAt) * CAPTION_CHARS_PER_SECOND) / 1000,
  )
  const { text } = state
  if (limit >= text.length) return text
  if (/\s/.test(text[limit])) return text.slice(0, limit).trimEnd()
  const cut = text.slice(0, limit).search(/\s\S*$/)
  return cut < 0 ? '' : text.slice(0, cut).trimEnd()
}

// Feeds data channel events through the reducer and reports the visible text on a timer.
export function trackPatientCaption(
  onChange: (text: string | null, turnId?: string) => void,
  clock: () => number = Date.now,
) {
  let state: PatientCaption = null
  let timer: ReturnType<typeof setInterval> | undefined
  let shown: string | null = null
  function emit(text: string | null) {
    if (text === shown) return
    shown = text
    onChange(text, text === null ? undefined : state?.turnId)
  }
  function stopTimer() {
    clearInterval(timer)
    timer = undefined
  }
  function render() {
    emit(state ? visibleCaption(state, clock()) || null : null)
  }
  return {
    handle(event: CaptionEvent) {
      const next = reduceCaption(state, event, clock())
      if (next === state) return
      state = next
      if (state?.startedAt !== null && state && !timer)
        timer = setInterval(render, 100)
      if (!state) stopTimer()
      render()
    },
    // Playback ended: nothing is left to pace, so show the whole text until the snapshot replaces it.
    finish(responseId: string) {
      if (state?.responseId !== responseId || state.startedAt === null) return
      stopTimer()
      emit(state.text || null)
    },
    stop() {
      state = null
      stopTimer()
      emit(null)
    },
  }
}
