import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CASES, lengthLine } from '../src/components/start/cases'
import { StartScreen } from '../src/components/start/start-screen'
import { rmsLevel, smoothLevel } from '../src/components/start/use-mic-level'

const render = (cases = CASES) =>
  renderToStaticMarkup(
    createElement(StartScreen, {
      length: { minutes: 8, findings: 28 },
      cases,
      phase: 'idle',
      hasSession: false,
      onStart: () => {},
      onCancel: () => {},
    }),
  )

test('the start screen renders one card per case, selected when alone', () => {
  const one = render()
  assert.equal(one.match(/name="patient"/g)?.length, 1)
  assert.match(one, /name="patient"[^>]*checked/)
  const two = render([
    ...CASES,
    { ...CASES[0], caseId: 'second', manner: 'Reserved', note: 'Opens up' },
  ])
  assert.equal(two.match(/name="patient"/g)?.length, 2)
  assert.match(two, /Reserved/)
  assert.match(two, /8 minutes · 28 findings to uncover/)
})

test('the start screen names no patient, diagnosis or symptom', () => {
  assert.doesNotMatch(render(), /Thomas|Berger|angina|chest/i)
})

test('lengthLine reads the numbers it is given', () => {
  assert.equal(
    lengthLine({ minutes: 3, findings: 10 }),
    '3 minutes · 10 findings to uncover',
  )
  assert.equal(
    lengthLine({ minutes: 1, findings: 2 }).startsWith('1 minute '),
    true,
  )
})

test('rmsLevel maps samples to 0..1', () => {
  assert.equal(rmsLevel(new Float32Array(0)), 0)
  assert.equal(rmsLevel(new Float32Array(256)), 0)
  assert.equal(rmsLevel(new Float32Array(256).fill(1)), 1)
  const quiet = rmsLevel(new Float32Array(256).fill(0.03))
  assert.ok(quiet > 0 && quiet < 0.2)
  assert.equal(rmsLevel(new Float32Array(256).fill(-0.03)), quiet)
})

test('smoothLevel rises at once and falls slowly', () => {
  assert.equal(smoothLevel(0.2, 0.8), 0.8)
  const fall = smoothLevel(0.8, 0)
  assert.ok(fall > 0.5 && fall < 0.8)
})
