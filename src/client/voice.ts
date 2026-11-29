import { captureCaption, type Caption } from './captions'
import { trackPatientCaption } from './patient-caption'
import { hasWords } from '../shared/session'
import { captureConstraints, loadMicrophoneFilter } from './microphone'
import { calibrateRoomMicrophone, type MicCheck } from './crowded-room'

export type Activity = 'listening' | 'thinking' | 'speaking' | 'student'
export type MicMode = 'hold' | 'hands-free' | 'crowded'
type Callbacks = {
  micCheck: (step: MicCheck) => void
  manualMic: () => void
  activity: (activity: Activity) => void
  error: (message: string) => void
  caption: (caption: Caption) => void
  patientCaption: (text: string | null, turnId?: string) => void
  refresh: () => void
  event?: (event: unknown) => void
  post: (action: string, data: object) => Promise<unknown>
}
export type MouthPose = { openness: number; rounded: number }
export type Voice = ReturnType<typeof createVoice>
export function createVoice(cb: Callbacks) {
  const peer = new RTCPeerConnection()
  const channel = peer.createDataChannel('oai-events')
  const audio = new Audio()
  audio.autoplay = true
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  analyser.smoothingTimeConstant = 0.35
  const samples = new Float32Array(analyser.fftSize)
  const spectrum = new Float32Array(analyser.frequencyBinCount)
  let local: MediaStream | null = null
  let filter: Awaited<ReturnType<typeof loadMicrophoneFilter>>
  let roomMic: Awaited<ReturnType<typeof calibrateRoomMicrophone>> | undefined
  const setup = new AbortController()
  let manualMic = false
  let holding = false
  let released = false
  let activeSpeech: string | undefined
  let releaseTimer: ReturnType<typeof setTimeout> | undefined
  function commitHeldSpeech() {
    clearTimeout(releaseTimer)
    releaseTimer = undefined
    if (manualMic && activeSpeech && channel.readyState === 'open') {
      channel.send(JSON.stringify({ type: 'input_audio_buffer.commit' }))
      activeSpeech = undefined
      released = false
    }
  }
  let outgoing: MediaStream | undefined
  let source: MediaStreamAudioSourceNode | null = null
  let closed = false
  let finishing = false
  let pendingInputItem: string | undefined
  const observedInputItems = new Set<string>()
  let ackFrame = 0
  let response: string | null = null
  let playback: { responseId: string; latencyMs: number | null } | undefined
  let heard = false
  let endOfSpeech: number | null = null
  let replyToSpeechEnd: number | null = null
  let latency: number | null = null
  let rejectConnection: (error: Error) => void = () => {}
  const patient = trackPatientCaption(cb.patientCaption)
  const opened = new Promise<void>((resolve, reject) => {
    rejectConnection = reject
    channel.onopen = () => resolve()
    channel.onerror = () =>
      reject(new Error('The voice data connection failed.'))
  })
  void opened.catch(() => {})
  function stopMeter() {
    cancelAnimationFrame(ackFrame)
    ackFrame = 0
    response = null
  }
  function meter() {
    if (closed || !response) return
    analyser.getFloatTimeDomainData(samples)
    if (
      source &&
      !audio.paused &&
      !audio.muted &&
      ctx.state === 'running' &&
      samples.some((s) => Math.abs(s) > 0.005)
    ) {
      heard = true
      latency =
        replyToSpeechEnd === null
          ? null
          : Math.max(0, Math.round(performance.now() - replyToSpeechEnd))
      return
    }
    ackFrame = requestAnimationFrame(meter)
  }
  function sampleMouth(): MouthPose | null {
    if (
      !response ||
      !source ||
      audio.paused ||
      audio.muted ||
      ctx.state !== 'running'
    )
      return null
    analyser.getFloatTimeDomainData(samples)
    const rms = Math.sqrt(
      samples.reduce((sum, n) => sum + n * n, 0) / samples.length,
    )
    if (rms < 0.007) return null
    analyser.getFloatFrequencyData(spectrum)
    // A low second formant is a useful cue for rounded vowels. Use the remote
    // speaker only, so microphone bleed and student speech cannot move the face.
    let low = 0
    let high = 0
    let hiss = 0
    const hzPerBin = ctx.sampleRate / analyser.fftSize
    for (let bin = 1; bin * hzPerBin < 7500 && bin < spectrum.length; bin++) {
      const power = 10 ** (Math.min(spectrum[bin], analyser.maxDecibels) / 10)
      if (bin * hzPerBin < 1100) low += power
      else if (bin * hzPerBin < 3000) high += power
      else hiss += power
    }
    // Sibilants can be loud with a small jaw opening. Keep their corners
    // spread while adjacent voiced sounds recover their fuller aperture.
    const frication = hiss / (1e-12 + low + high + hiss)
    return {
      openness:
        Math.min(1, Math.sqrt((rms - 0.007) / 0.16)) * (1 - 0.68 * frication),
      // A continuous spectral cue lets the lips travel through intermediate
      // vowel shapes as adjacent sounds run together.
      rounded:
        (1 - frication) *
        Math.max(
          0,
          Math.min(1, (Math.log2((low + 1e-12) / (high + 1e-12)) - 1) / 4),
        ),
    }
  }
  function close() {
    if (closed) return
    closed = true
    patient.stop()
    clearTimeout(releaseTimer)
    setup.abort()
    rejectConnection(new Error('Voice connection closed.'))
    stopMeter()
    local?.getTracks().forEach((t) => t.stop())
    filter?.close()
    roomMic?.close()
    channel.close()
    peer.close()
    audio.pause()
    audio.srcObject = null
    source?.disconnect()
    void ctx.close().catch(() => {})
  }
  function enableMicrophone(enabled: boolean) {
    roomMic?.listen(enabled, manualMic)
    for (const stream of [local, outgoing])
      stream?.getAudioTracks().forEach((track) => {
        track.enabled = enabled
      })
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
    const itemId = event.item_id
    if (
      event.type === 'input_audio_buffer.speech_started' &&
      typeof itemId === 'string' &&
      !observedInputItems.has(itemId)
    ) {
      activeSpeech = itemId
      // A quick release can precede the server's first VAD notification.
      if (manualMic && !holding && released && releaseTimer === undefined)
        releaseTimer = setTimeout(commitHeldSpeech, 0)
    }
    if (
      (event.type === 'input_audio_buffer.speech_stopped' ||
        event.type === 'input_audio_buffer.committed') &&
      activeSpeech === itemId
    )
      activeSpeech = undefined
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
    patient.handle(event)
    if (
      latestInput &&
      !response &&
      event.type === 'conversation.item.input_audio_transcription.completed' &&
      typeof event.transcript === 'string' &&
      !hasWords(event.transcript)
    ) {
      cb.activity('listening')
      cb.refresh()
    }
    switch (event.type) {
      case 'input_audio_buffer.speech_started':
        if (!response) cb.activity('student')
        break
      case 'input_audio_buffer.speech_stopped':
        endOfSpeech = performance.now()
        if (!response) cb.activity('thinking')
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
        if (!response) cb.activity('thinking')
        break
      case 'output_audio_buffer.started':
        stopMeter()
        response = event.response_id
        replyToSpeechEnd = endOfSpeech
        heard = false
        latency = null
        cb.activity('speaking')
        cb.refresh()
        meter()
        break
      case 'output_audio_buffer.stopped':
        patient.finish(event.response_id)
        if (!response || response !== event.response_id) break
        if (heard) {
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
        stopMeter()
        cb.activity('listening')
        cb.refresh()
        break
      case 'output_audio_buffer.cleared':
        if (!response || (event.response_id && response !== event.response_id))
          break
        stopMeter()
        cb.activity('thinking')
        cb.refresh()
        break
    }
  }
  async function start(micMode: MicMode = 'hold') {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error(
        'Microphone access needs localhost or HTTPS. You can also start a text session.',
      )
    await ctx.resume()
    if (micMode === 'hands-free') filter = await loadMicrophoneFilter()
    if (closed || finishing) {
      filter?.close()
      throw new Error('Connection cancelled.')
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      // Some capture devices only honor noiseSuppression when the track is opened.
      audio:
        micMode === 'hands-free'
          ? captureConstraints(!filter?.available)
          : { ...captureConstraints(true), autoGainControl: false },
    })
    if (closed || finishing) {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('Connection cancelled.')
    }
    local = stream
    manualMic = micMode === 'hold'
    if (micMode === 'crowded') {
      roomMic = await calibrateRoomMicrophone(
        ctx,
        stream,
        setup.signal,
        cb.micCheck,
        cb.error,
      )
      if (closed || finishing) {
        roomMic?.close()
        throw new Error('Connection cancelled.')
      }
      manualMic = !roomMic
      cb.micCheck(null)
    }
    if (manualMic) cb.manualMic()
    outgoing = roomMic?.stream ?? filter?.connect(stream) ?? stream
    enableMicrophone(false)
    for (const track of outgoing.getAudioTracks())
      peer.addTrack(track, outgoing)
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
    enableMicrophone(!manualMic)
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
    sampleMouth,
    lastPlayback: () => playback,
    stats: () => peer.getStats(),
    connectionState: () => peer.connectionState,
    pendingInputItem: () => pendingInputItem,
    finishInput: () => {
      finishing = true
      setup.abort()
      enableMicrophone(false)
      commitHeldSpeech()
      audio.pause()
      stopMeter()
      patient.stop()
    },
    mute: (muted: boolean) => enableMicrophone(!muted && !finishing && !closed),
    switchToHoldToSpeak: () => {
      if (manualMic || closed || finishing) return
      manualMic = true
      enableMicrophone(false)
      cb.manualMic()
    },
    switchToHandsFree: async () => {
      if (!manualMic || closed || finishing) return false
      clearTimeout(releaseTimer)
      releaseTimer = undefined
      manualMic = false
      holding = false
      released = false
      // Hold mode turns automatic gain off. An open microphone without the room gate needs it.
      if (!roomMic)
        await Promise.all(
          (local?.getAudioTracks() ?? []).map((track) =>
            Promise.resolve()
              .then(() => track.applyConstraints(captureConstraints(true)))
              .catch(() => {}),
          ),
        )
      if (closed || finishing || manualMic) return false
      enableMicrophone(true)
      return true
    },
    hold: (pressed: boolean) => {
      if (!manualMic || closed || finishing) return false
      if (holding === pressed) return true
      holding = pressed
      released = !pressed
      clearTimeout(releaseTimer)
      releaseTimer = undefined
      enableMicrophone(pressed)
      // Muting a WebRTC track can stop packets before VAD observes a trailing pause.
      // Allow in-flight speech to arrive, then finish any item still open on release.
      if (!pressed) releaseTimer = setTimeout(commitHeldSpeech, 350)
      return true
    },
  }
}
