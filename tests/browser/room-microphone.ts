declare global {
  interface Window {
    roomMic: {
      context: AudioContext
      track: MediaStreamTrack
      requestedAudio: MediaStreamConstraints['audio']
      setNoise(enabled: boolean): void
      speak(): void
    }
    outgoingMicrophone: MediaStreamTrack
  }
}

// Playwright serializes this function into the page, so the source is self-contained.
export function installRoomMicrophone(encodedQuestion?: string) {
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const context = new AudioContext()
    await context.resume()
    const input = context.createMediaStreamDestination()
    const noise = context.createGain()
    noise.connect(input)
    const buffer = context.createBuffer(
      1,
      context.sampleRate * 2,
      context.sampleRate,
    )
    const samples = buffer.getChannelData(0)
    let seed = 1
    let fan = 0
    for (let i = 0; i < samples.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const white = 2 * (seed / 4294967296) - 1
      fan = 0.93 * fan + 0.07 * white
      const seconds = i / context.sampleRate
      const hum = Math.sin(2 * Math.PI * 120 * seconds)
      const keyTap = Math.exp(-300 * (seconds % 0.5)) * white
      samples[i] = 0.22 * fan + 0.01 * hum + 0.055 * keyTap
    }
    const room = context.createBufferSource()
    room.buffer = buffer
    room.loop = true
    room.connect(noise)
    room.start()
    const question =
      encodedQuestion &&
      (await context.decodeAudioData(
        Uint8Array.from(atob(encodedQuestion), (c) => c.charCodeAt(0)).buffer,
      ))
    window.roomMic = {
      context,
      requestedAudio: constraints?.audio,
      track: input.stream.getAudioTracks()[0],
      setNoise(enabled) {
        noise.gain.value = enabled ? 1 : 0
      },
      speak() {
        if (!question) throw new Error('No speech fixture configured')
        const source = context.createBufferSource()
        source.buffer = question
        source.connect(input)
        source.start()
      },
    }
    return input.stream
  }
}
