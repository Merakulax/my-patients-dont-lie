import assert from 'node:assert/strict'
import test from 'node:test'
import {
  playbackGraceMs,
  playbackStopped,
  playbackTick,
  soundDetected,
  startPlaybackCheck,
} from '../src/client/playback-check'

test('sound detected before the stop event is sent at the stop event', () => {
  const check = startPlaybackCheck()
  assert.equal(playbackTick(check, 10), 'wait')
  assert.equal(soundDetected(check), 'wait')
  assert.equal(playbackTick(check, 20), 'wait')
  assert.equal(playbackStopped(check, 100), 'send')
})

test('sound detected within the grace period is sent at once', () => {
  const check = startPlaybackCheck()
  assert.equal(playbackStopped(check, 100), 'wait')
  assert.equal(playbackTick(check, 100 + playbackGraceMs - 1), 'wait')
  assert.equal(soundDetected(check), 'send')
})

test('no sound at all gives up once the grace period has passed', () => {
  const check = startPlaybackCheck()
  assert.equal(playbackTick(check, 5000), 'wait')
  assert.equal(playbackStopped(check, 100), 'wait')
  assert.equal(playbackTick(check, 100 + playbackGraceMs - 1), 'wait')
  assert.equal(playbackTick(check, 100 + playbackGraceMs), 'give-up')
})

test('a new reply starts from a fresh check, so the old grace period cannot give credit', () => {
  const old = startPlaybackCheck()
  playbackStopped(old, 100)
  const next = startPlaybackCheck()
  assert.equal(playbackTick(next, 100 + playbackGraceMs), 'wait')
  assert.equal(next.stoppedAt, null)
  assert.equal(next.heard, false)
})
