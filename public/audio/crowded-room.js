// The room and voice checks stay on the device. Only gated audio leaves this node.
// Below the knee the signal passes unchanged. Louder peaks bend toward 1 instead of clipping.
const KNEE = 0.7
function limit(x) {
  const magnitude = Math.abs(x)
  if (magnitude <= KNEE) return x
  const over = (magnitude - KNEE) / (1 - KNEE)
  return Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh(over))
}
class CrowdedRoomMicrophone extends AudioWorkletProcessor {
  constructor() {
    super()
    this.stage = 'room'
    this.levels = []
    this.frameSize = Math.round(sampleRate / 100)
    this.frameEnergy = 0
    this.frameSamples = 0
    this.delay = new Float32Array(Math.round(sampleRate * 0.1))
    this.ramp = 1 / (sampleRate * 0.005)
    this.resetAudio()
    this.port.onmessage = ({ data }) => {
      if (!['armed', 'paused', 'held'].includes(this.stage)) return
      this.stage =
        data === 'listen' ? 'armed' : data === 'hold' ? 'held' : 'paused'
      this.resetAudio()
    }
  }
  resetAudio() {
    this.delay.fill(0)
    this.position = 0
    this.above = 0
    this.hold = 0
    this.gain = 0
    this.frameEnergy = 0
    this.frameSamples = 0
  }
  measure(power) {
    if (this.stage === 'armed') {
      this.above = power >= this.threshold ? this.above + 1 : 0
      // Require a sustained onset, then carry soft syllables and short pauses.
      if (this.above >= 3) this.hold = 30
      else if (this.hold > 0) this.hold--
      return
    }
    this.levels.push(power)
    const room = this.stage === 'room'
    if (this.levels.length < (room ? 220 : 360)) return
    // Leave time to read each prompt. Percentiles avoid calibrating to a single transient.
    const levels = this.levels.slice(room ? 20 : 40).sort((a, b) => a - b)
    this.levels = []
    if (room) {
      this.roomPower = levels[Math.floor(0.96 * levels.length)]
      this.stage = 'voice'
      this.port.postMessage('voice')
      return
    }
    const voicePower = levels[Math.floor(0.85 * levels.length)]
    if (voicePower < Math.max(1e-7, this.roomPower * 4)) {
      this.stage = 'failed'
      this.port.postMessage('too-close')
      return
    }
    // Open 5 dB above the loud room frames and within 7 dB of the reference voice.
    this.threshold = Math.max(
      this.roomPower * 10 ** 0.5,
      voicePower * 10 ** -0.7,
    )
    this.makeup = Math.min(3, Math.max(1, 0.16 / Math.sqrt(voicePower)))
    this.stage = 'paused'
    this.port.postMessage('ready')
  }
  process(inputs, outputs) {
    const input = inputs[0]?.[0]
    const output = outputs[0]?.[0]
    if (!input || !output || this.stage === 'paused' || this.stage === 'failed')
      return true
    if (this.stage === 'held') {
      for (let i = 0; i < input.length; i++)
        output[i] = limit(input[i] * this.makeup)
      return true
    }
    for (let i = 0; i < input.length; i++) {
      const sample = input[i]
      this.frameEnergy += sample * sample
      if (++this.frameSamples === this.frameSize) {
        this.measure(this.frameEnergy / this.frameSize)
        this.frameSamples = 0
        this.frameEnergy = 0
      }
      if (this.stage !== 'armed') continue
      const delayed = this.delay[this.position]
      this.delay[this.position] = sample
      this.position = (this.position + 1) % this.delay.length
      this.gain =
        this.hold > 0
          ? Math.min(1, this.gain + this.ramp)
          : Math.max(0, this.gain - this.ramp)
      output[i] = limit(delayed * this.gain * this.makeup)
    }
    return true
  }
}
registerProcessor('crowded-room-microphone', CrowdedRoomMicrophone)
