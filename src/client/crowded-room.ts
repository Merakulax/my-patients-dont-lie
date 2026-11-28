export type MicCheck = 'room' | 'voice' | null

export async function calibrateRoomMicrophone(
  context: AudioContext,
  stream: MediaStream,
  signal: AbortSignal,
  progress: (step: MicCheck) => void,
  reportError: (message: string) => void,
) {
  let loadTimer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      context.audioWorklet.addModule('/audio/crowded-room.js'),
      new Promise<never>((_, reject) => {
        loadTimer = setTimeout(
          () => reject(new Error('Microphone filter load timed out.')),
          4000,
        )
      }),
    ])
  } catch {
    signal.throwIfAborted()
    return
  } finally {
    clearTimeout(loadTimer)
  }
  signal.throwIfAborted()
  const source = context.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(context, 'crowded-room-microphone', {
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
  const output = context.createMediaStreamDestination()
  output.channelCount = 1
  function close() {
    source.disconnect()
    node.disconnect()
    node.port.close()
    output.stream.getTracks().forEach((track) => track.stop())
  }
  try {
    const separated = await new Promise<boolean>((resolve, reject) => {
      const abort = () => finish(new Error('Microphone check cancelled.'))
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              'The microphone check timed out. Check your input device and try again.',
            ),
          ),
        15000,
      )
      function finish(error?: Error, separated = true) {
        clearTimeout(timer)
        signal.removeEventListener('abort', abort)
        node.port.onmessage = null
        if (error) reject(error)
        else resolve(separated)
      }
      signal.addEventListener('abort', abort, { once: true })
      node.onprocessorerror = () =>
        finish(
          new Error(
            'The microphone check could not run. Try standard voice mode.',
          ),
        )
      node.port.onmessage = ({ data }) => {
        if (data === 'voice') progress('voice')
        if (data === 'ready') finish()
        if (data === 'too-close') finish(undefined, false)
      }
      progress('room')
      source.connect(node).connect(output)
    })
    signal.throwIfAborted()
    if (!separated) {
      close()
      return
    }
    node.onprocessorerror = () =>
      reportError(
        'Crowded room filtering stopped. Reconnect to check the microphone again.',
      )
    return {
      stream: output.stream,
      listen: (enabled: boolean, manual: boolean) =>
        node.port.postMessage(enabled ? (manual ? 'hold' : 'listen') : 'pause'),
      close,
    }
  } catch (error) {
    close()
    throw error
  }
}
