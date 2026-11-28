import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlayoutDelay, playoutDelayMs } from '../src/client/playout'

test('playout delay defaults to 200 ms and accepts an override', () => {
  assert.equal(playoutDelayMs(undefined), 200)
  assert.equal(playoutDelayMs(''), 200)
  assert.equal(playoutDelayMs('nonsense'), 200)
  assert.equal(playoutDelayMs('-5'), 200)
  assert.equal(playoutDelayMs('0'), 0)
  assert.equal(playoutDelayMs('120'), 120)
  assert.equal(playoutDelayMs('99999'), 4000)
})

test('playout delay is set only where the browser supports it', () => {
  const receiver = { jitterBufferTarget: null as number | null }
  assert.equal(applyPlayoutDelay(receiver, 200), true)
  assert.equal(receiver.jitterBufferTarget, 200)

  const untouched = { jitterBufferTarget: null as number | null }
  assert.equal(applyPlayoutDelay(untouched, 0), false)
  assert.equal(untouched.jitterBufferTarget, null)

  assert.equal(applyPlayoutDelay({}, 200), false)
  assert.equal(applyPlayoutDelay(undefined, 200), false)
})
