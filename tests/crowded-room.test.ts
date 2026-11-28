import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const processor = readFileSync(
  new URL('../public/audio/crowded-room.js', import.meta.url),
  'utf8',
)
type Worklet = {
  port: { onmessage: (event: { data: string }) => void }
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean
}

function microphone() {
  const messages: string[] = []
  let Node!: new () => Worklet
  runInNewContext(processor, {
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      port = { postMessage: (msg: string) => messages.push(msg) }
    },
    registerProcessor: (_name: string, ctor: typeof Node) => {
      Node = ctor
    },
  })
  const mic = new Node()
  let sample = 0
  function play(amplitude: number, milliseconds: number) {
    const frame = new Float32Array(128)
    const samples = Math.round(48 * milliseconds)
    const output = new Float32Array(samples)
    for (let i = 0; i < samples; i += frame.length) {
      const length = Math.min(frame.length, samples - i)
      for (let j = 0; j < length; j++, sample++)
        frame[j] = amplitude * Math.sin((2 * Math.PI * 250 * sample) / 48000)
      mic.process(
        [[frame.subarray(0, length)]],
        [[output.subarray(i, i + length)]],
      )
    }
    return output
  }
  return {
    messages,
    play,
    mode: (data: string) => mic.port.onmessage({ data }),
  }
}

test('calibration stays local, room speech stays closed and pre-roll preserves a quiet initial consonant', () => {
  const mic = microphone()
  assert(mic.play(0.02, 2200).every((v) => v === 0))
  assert(mic.play(0.13, 3600).every((v) => v === 0))
  assert.deepEqual(mic.messages, ['voice', 'ready'])
  mic.mode('listen')
  assert(mic.play(0.022, 900).every((v) => v === 0))
  // Nearby syllable peaks can briefly exceed the opening level.
  mic.play(0.14, 20)
  assert(mic.play(0.022, 160).every((v) => v === 0))
  // A longer background vowel 4 dB louder than calibration is still background.
  mic.play(0.032, 180)
  assert(mic.play(0.022, 180).every((v) => v === 0))
  mic.play(0.009, 40)
  const speech = mic.play(0.14, 180)
  // The 100 ms look-ahead spans 40 ms of soft onset before the vowel.
  assert(speech.subarray(65 * 48, 95 * 48).some((v) => Math.abs(v) > 0.008))
  assert(speech.subarray(110 * 48).some((v) => Math.abs(v) > 0.1))
  assert(
    mic
      .play(0.02, 700)
      .subarray(450 * 48)
      .every((v) => v === 0),
  )
  mic.play(0.2, 60)
  mic.mode('pause')
  mic.mode('listen')
  assert(mic.play(0.001, 200).every((v) => v === 0))
  mic.mode('hold')
  assert(mic.play(0.009, 40).some((v) => Math.abs(v) > 0.008))
  mic.mode('pause')
  assert(mic.play(0.14, 180).every((v) => v === 0))
})

test('similar-level voices and a silent voice check both leave the automatic microphone closed', () => {
  for (const voice of [0, 0.05]) {
    const mic = microphone()
    mic.play(0.04, 2200)
    mic.play(voice, 3600)
    assert.deepEqual(mic.messages, ['voice', 'too-close'])
    mic.mode('listen')
    assert(mic.play(0.25, 300).every((v) => v === 0))
  }
})
