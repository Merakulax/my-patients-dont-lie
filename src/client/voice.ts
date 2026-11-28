import { captureCaption, type Caption } from './captions'
import {
  playbackStopped,
  playbackTick,
  soundDetected,
  startPlaybackCheck,
  type PlaybackAction,
} from './playback-check'
import { hasWords } from '../shared/session'

type Activity = 'listening' | 'thinking' | 'speaking' | 'student'
type Callbacks = {
  activity: (activity: Activity) => void
  error: (message: string) => void
  caption: (caption: Caption) => void
  refresh: () => void
  event?: (event: unknown) => void
  post: (action: string, data: object) => Promise<unknown>
}
export type Voice = ReturnType<typeof createVoice>
export function createVoice(cb: Callbacks) {
  const peer = new RTCPeerConnection()
  const channel = peer.createDataChannel('oai-events')
  const audio = new Audio()
  audio.autoplay = true
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 256
  const samples = new Float32Array(analyser.fftSize)
  let local: MediaStream | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let closed = false
  let finishing = false
  let pendingInputItem: string | undefined
  const observedInputItems = new Set<string>()
  let ackTimer: ReturnType<typeof setTimeout> | undefined
  let response: string | null = null
  let playback: { responseId: string; latencyMs: number | null } | undefined
  let check = startPlaybackCheck()
  // True while the reply plays. `response` outlives it for the grace period of the playback check.
  let speaking = false
  let endOfSpeech: number | null = null
  let replyToSpeechEnd: number | null = null
  let latency: number | null = null
  let rejectConnection: (error: Error) => void = () => {}
  const opened = new Promise<void>((resolve, reject) => {
    rejectConnection = reject
    channel.onopen = () => resolve()
    channel.onerror = () =>
      reject(new Error('The voice data connection failed.'))
  })
  void opened.catch(() => {})
  function stopMeter() {
    clearTimeout(ackTimer)
    ackTimer = undefined
    response = null
    speaking = false
  }
  function sendHeard() {
    if (!response) return
    playback = { responseId: response, latencyMs: latency }
    void cb
      .post('heard', playback)
      .then(cb.refresh)
      .catch(() => {
        if (!closed)
          cb.error(
            'Playback evidence could not be saved. Check the connection.',
          )
      })
  }
  // Acts on the playback check and reports whether metering is finished.
  function act(action: PlaybackAction) {
    if (action === 'send') sendHeard()
    if (action === 'wait') return false
    stopMeter()
    return true
  }
  // Looks at the output once and reports whether metering can stop ticking.
  function sample() {
    if (closed || !response) return true
    // Sound was heard and the reply still plays: only the stop event is missing.
    if (check.heard && check.stoppedAt === null) return true
    analyser.getFloatTimeDomainData(samples)
    if (
      source &&
      !audio.paused &&
      !audio.muted &&
      ctx.state === 'running' &&
      samples.some((s) => Math.abs(s) > 0.005)
    ) {
      if (!check.heard)
        latency =
          replyToSpeechEnd === null
            ? null
            : Math.max(0, Math.round(performance.now() - replyToSpeechEnd))
      const action = soundDetected(check)
      // Before the stop event there is nothing left to do but wait for it.
      return action === 'wait' ? true : act(action)
    }
    return act(playbackTick(check, performance.now()))
  }
  function meter() {
    clearTimeout(ackTimer)
    ackTimer = sample() ? undefined : setTimeout(meter, 20)
  }
  function close() {
    if (closed) return
    closed = true
    rejectConnection(new Error('Voice connection closed.'))
    stopMeter()
    local?.getTracks().forEach((t) => t.stop())
    channel.close()
    peer.close()
    audio.pause()
    audio.srcObject = null
    source?.disconnect()
    void ctx.close().catch(() => {})
  }
  peer.ontrack = ({ streams, track }) => {
    if (closed || finishing) return
    const stream = streams[0] ?? new MediaStream([track])
    audio.srcObject = stream
    source = ctx.createMediaStreamSource(stream)
    source.connect(analyser)
    void audio
      .play()
      .catch(() =>
        cb.error(
          'Audio playback was blocked. Allow sound for this site and reconnect.',
        ),
      )
  }
  peer.onconnectionstatechange = () => {
    if (
      !closed &&
      !finishing &&
      ['failed', 'disconnected'].includes(peer.connectionState)
    )
      cb.error(
        'Voice disconnected. End this session to review the turns you completed.',
      )
  }
  const handleCaption = captureCaption(cb.caption)
  channel.onmessage = (e) => {
    if (closed) return
    let event
    try {
      event = JSON.parse(e.data)
    } catch {
      return
    }
    cb.event?.(event)
    // Timers slow down in a background tab, messages do not: every event of a playing reply is a chance to hear it.
    if (response && !check.heard && sample()) clearTimeout(ackTimer)
    const itemId = event.item_id
    const latestInput =
      typeof itemId === 'string' && itemId === pendingInputItem
    if (typeof itemId === 'string') {
      switch (event.type) {
        case 'input_audio_buffer.speech_started':
        case 'input_audio_buffer.speech_stopped':
        case 'input_audio_buffer.committed':
          if (!observedInputItems.has(itemId)) {
            observedInputItems.add(itemId)
            pendingInputItem = itemId
          }
          break
        case 'conversation.item.input_audio_transcription.completed':
        case 'conversation.item.input_audio_transcription.failed':
          observedInputItems.add(itemId)
          if (pendingInputItem === itemId) pendingInputItem = undefined
          break
      }
    }
    handleCaption(event)
    if (finishing) return
    if (
      latestInput &&
      !speaking &&
      event.type === 'conversation.item.input_audio_transcription.completed' &&
      typeof event.transcript === 'string' &&
      !hasWords(event.transcript)
    ) {
      cb.activity('listening')
      cb.refresh()
    }
    switch (event.type) {
      case 'input_audio_buffer.speech_started':
        if (!speaking) cb.activity('student')
        break
      case 'input_audio_buffer.speech_stopped':
        endOfSpeech = performance.now()
        if (!speaking) cb.activity('thinking')
        break
      case 'conversation.item.done':
        if (event.item?.type === 'function_call_output') {
          let output
          try {
            output = JSON.parse(event.item.output)
          } catch {
            break
          }
          if (output?.action === 'listen') {
            cb.activity('listening')
            cb.refresh()
          }
        }
        break
      case 'response.created':
        if (!speaking) cb.activity('thinking')
        break
      case 'output_audio_buffer.started':
        stopMeter()
        response = event.response_id
        speaking = true
        replyToSpeechEnd = endOfSpeech
        check = startPlaybackCheck()
        latency = null
        cb.activity('speaking')
        cb.refresh()
        meter()
        break
      case 'output_audio_buffer.stopped':
        if (!response || response !== event.response_id) break
        speaking = false
        // Without sound yet, metering goes on for a grace period (see playback-check.ts).
        if (!act(playbackStopped(check, performance.now()))) meter()
        cb.activity('listening')
        cb.refresh()
        break
      case 'output_audio_buffer.cleared':
        if (!response || (event.response_id && response !== event.response_id)) break
        stopMeter()
        cb.activity('thinking')
        cb.refresh()
        break
    }
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        'Microphone access needs localhost or HTTPS. You can also start a text session.',
      )
    await ctx.resume()
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
    if (closed || finishing) {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('Connection cancelled.')
    }
    local = stream
    for (const track of stream.getAudioTracks()) {
      track.enabled = false
      peer.addTrack(track, stream)
    }
    const offer = await peer.createOffer()
    await peer.setLocalDescription(offer)
    const answer = (await cb.post('connect', { sdp: offer.sdp })) as {
      sdp: string
    }
    if (closed || finishing) throw new Error('Connection cancelled.')
    await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        opened,
        new Promise<void>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new Error(
                  'The voice connection timed out. Check the network or try text practice.',
                ),
              ),
            20000,
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
    if (closed || finishing) throw new Error('Connection cancelled.')
    await cb.post('ready', {})
    if (closed || finishing) return
    for (const t of stream.getAudioTracks()) t.enabled = true
  }
  function submit(text: string) {
    if (closed || finishing || channel.readyState !== 'open')
      throw new Error('The voice connection is unavailable.')
    channel.send(
      JSON.stringify({
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text }],
        },
      }),
    )
    endOfSpeech = performance.now()
    cb.activity('thinking')
  }
  return {
    start,
    close,
    submit,
    lastPlayback: () => playback,
    stats: () => peer.getStats(),
    connectionState: () => peer.connectionState,
    pendingInputItem: () => pendingInputItem,
    finishInput: () => {
      finishing = true
      local?.getAudioTracks().forEach((track) => {
        track.enabled = false
      })
      audio.pause()
      stopMeter()
    },
    mute: (muted: boolean) =>
      local?.getAudioTracks().forEach((t) => {
        t.enabled = !muted && !finishing
      }),
  }
}
