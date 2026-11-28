import {
  hasWords,
  transcriptWords,
  type InputTranscript,
  type VisibleTurn,
} from '../shared/session'

export type Caption = InputTranscript & {
  id: string
  createdAt: number
}

type CaptionEvent = {
  type: string
  item_id?: string
  event_id?: string
  delta?: string
  transcript?: string
}

// WebRTC carries ordered events, but recognition of consecutive utterances can finish out of order.
export function captureCaption(onChange: (caption: Caption) => void) {
  const items = new Map<string, Caption>()
  const deltas = new Set<string>()
  return (event: CaptionEvent) => {
    const id = event.item_id
    if (!id) return
    const previous = items.get(id)
    if (previous?.status === 'completed') return
    const base = { id, createdAt: previous?.createdAt ?? Date.now() }
    let caption: Caption
    switch (event.type) {
      case 'input_audio_buffer.committed':
        if (previous) return
        caption = { ...base, status: 'pending' }
        break
      case 'conversation.item.input_audio_transcription.delta':
        if (previous?.status === 'failed' || !event.delta) return
        if (event.event_id) {
          if (deltas.has(event.event_id)) return
          deltas.add(event.event_id)
        }
        caption = {
          ...base,
          status: 'pending',
          text: (previous?.text ?? '') + event.delta,
        }
        break
      case 'conversation.item.input_audio_transcription.completed':
        if (typeof event.transcript !== 'string') return
        caption = { ...base, status: 'completed', text: event.transcript }
        break
      case 'conversation.item.input_audio_transcription.failed':
        if (previous?.status === 'failed') return
        caption = { ...base, status: 'failed' }
        break
      default:
        return
    }
    items.set(id, caption)
    onChange(caption)
  }
}

type TranscriptRow = {
  id: string
  createdAt: number
  turn?: VisibleTurn
  label?: string
  question?: string
  interpretation?: string
  provisional?: string
}
function transcriptRow(
  id: string,
  createdAt: number,
  turn?: VisibleTurn,
  live?: Caption,
): TranscriptRow {
  const row = { id, createdAt, turn }
  if (turn?.input === 'opening') return row
  if (turn?.input === 'typed')
    return { ...row, label: 'You', question: turn.question }
  const saved = turn?.inputTranscript
  const caption = saved && saved.status !== 'pending' ? saved : (live ?? saved)
  if (!caption)
    return {
      ...row,
      label: 'You · model interpretation',
      question: turn?.question,
    }
  if (caption.status === 'failed')
    return { ...row, label: 'You', question: 'Speech transcript unavailable.' }
  if (caption.status === 'pending')
    return {
      ...row,
      label: 'You · transcribing',
      question: caption.text || 'Transcribing…',
    }
  return {
    ...row,
    label: 'You · speech transcript',
    question: hasWords(caption.text)
      ? caption.text!.trim()
      : 'No speech recognized.',
    ...(turn?.decisionQuestionSource === 'realtime_audio' &&
      hasWords(caption.text) &&
      turn.question.trim() &&
      transcriptWords(turn.question) !== transcriptWords(caption.text!) && {
        interpretation: turn.question,
      }),
  }
}

// What the patient is saying right now, before the server has confirmed the reply.
export type PatientSpeech = { text: string; turnId?: string }

export function transcriptRows(
  turns: VisibleTurn[],
  captions: ReadonlyMap<string, Caption>,
  speech?: PatientSpeech | string | null,
): TranscriptRow[] {
  const savedIds = new Set(turns.map((turn) => turn.id))
  const rows = turns.map((turn) =>
    transcriptRow(turn.id, turn.createdAt, turn, captions.get(turn.id)),
  )
  for (const caption of captions.values()) {
    if (!savedIds.has(caption.id))
      rows.push(
        transcriptRow(caption.id, caption.createdAt, undefined, caption),
      )
  }
  rows.sort((a, b) => a.createdAt - b.createdAt)
  // Display only: shown under the turn being answered while it waits for the confirmed reply.
  const { text, turnId } =
    typeof speech === 'string' ? { text: speech } : (speech ?? { text: '' })
  if (!text) return rows
  const waiting = (turn: VisibleTurn) => turn.status === 'pending' && !turn.text
  // A newer row can be a breath or the next question, so the last row is not always the one.
  const target = turnId
    ? rows.find((row) => row.id === turnId && (!row.turn || waiting(row.turn)))
    : rows.findLast(
        ({ turn }) =>
          turn &&
          waiting(turn) &&
          (!!turn.question || turn.input === 'opening'),
      )
  if (target) target.provisional = text
  return rows
}
