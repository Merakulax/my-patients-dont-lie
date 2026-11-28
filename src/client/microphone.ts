import { NoiseSuppressorWorklet_Name } from '@timephy/rnnoise-wasm'

export function captureConstraints(
  noiseSuppression: boolean,
): MediaTrackConstraints {
  return {
    channelCount: { ideal: 1 },
    echoCancellation: true,
    noiseSuppression,
    autoGainControl: true,
  }
}

function requestNativeSuppression(stream: MediaStream) {
  const [track] = stream.getAudioTracks()
  if (track?.readyState === 'live')
    void track.applyConstraints(captureConstraints(true)).catch(() => {})
}

export async function loadMicrophoneFilter() {
  if (typeof AudioWorkletNode === 'undefined') return
  let ctx: AudioContext | undefined
  let output: MediaStreamAudioDestinationNode | undefined
  let startupTimer: ReturnType<typeof setTimeout> | undefined
  function close() {
    output?.stream.getTracks().forEach((track) => track.stop())
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {})
  }
  try {
    // RNNoise expects 480-sample frames at 48 kHz, independent of the speaker device.
    const context = new AudioContext({
      sampleRate: 48000,
      latencyHint: 'interactive',
    })
    ctx = context
    await Promise.race([
      Promise.all([
        context.resume(),
        context.audioWorklet.addModule('/audio/rnnoise/worklet.js'),
      ]),
      new Promise<never>((_, reject) => {
        startupTimer = setTimeout(
          () => reject(new Error('Microphone filter load timed out.')),
          4000,
        )
      }),
    ])
    const filter = new AudioWorkletNode(context, NoiseSuppressorWorklet_Name, {
      channelCount: 1,
      channelCountMode: 'explicit',
      outputChannelCount: [1],
    })
    const destination = context.createMediaStreamDestination()
    output = destination
    destination.channelCount = 1
    filter.connect(destination)
    let source: MediaStreamAudioSourceNode | undefined
    let failed = false
    filter.onprocessorerror = () => {
      failed = true
      if (!source || context.state === 'closed') return
      // Keep audio flowing on the same WebRTC sender even if the worklet stops.
      source.disconnect()
      filter.disconnect()
      source.connect(destination)
      requestNativeSuppression(source.mediaStream)
    }
    return {
      get available() {
        return !failed
      },
      connect(stream: MediaStream) {
        if (!failed) {
          try {
            source = context.createMediaStreamSource(stream)
            source.connect(filter)
            return destination.stream
          } catch {
            // Some browsers cannot resample a device into a 48 kHz context.
          }
        }
        close()
        requestNativeSuppression(stream)
        return stream
      },
      close,
    }
  } catch (error) {
    console.warn('Microphone filter unavailable. Using browser capture.', error)
    close()
  } finally {
    clearTimeout(startupTimer)
  }
}
