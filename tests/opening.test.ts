import assert from 'node:assert/strict'
import test from 'node:test'
import { createPatient, decide, loadCase } from '../src/engine'
import { decideVoice } from '../src/engine/disclosure'
import { openingEmotion, openingGuidance } from '../src/engine/opening'

const ids = ['gp-001', 'gp-002', 'gp-003', 'gp-004']

test('the short opening is two sentences with the opening line as a tone example', () => {
  for (const id of ids) {
    const c = loadCase(id)
    const g = openingGuidance(c, 'short')
    assert.match(g, /two short sentences/)
    assert.ok(g.includes(c.opening_line))
    assert.doesNotMatch(g, /End once you have explained why you came/)
  }
})

test('the classic opening keeps the old guidance and the guarded face', () => {
  for (const id of ids) {
    const c = loadCase(id)
    assert.equal(
      openingGuidance(c, 'classic'),
      c.persona.voice.opening_guidance,
    )
    assert.equal(openingEmotion(c, 'classic'), 'guarded')
  }
})

test('the short opening starts from the persona mood', () => {
  assert.equal(openingEmotion(loadCase('gp-001'), 'short'), 'guarded')
  for (const id of ['gp-002', 'gp-003', 'gp-004'])
    assert.equal(openingEmotion(loadCase(id), 'short'), 'neutral')
})

test('Turn 0 still releases the opening facts and follows PATIENT_OPENING', () => {
  const before = process.env.PATIENT_OPENING
  try {
    for (const [style, emotion] of [
      [undefined, 'neutral'],
      ['classic', 'guarded'],
    ] as const) {
      if (style) process.env.PATIENT_OPENING = style
      else delete process.env.PATIENT_OPENING
      const state = createPatient('seed', 'gp-002')
      const { decision, release } = decideVoice(state, '', [], true)
      assert.equal(decision.emotion, emotion)
      assert.equal(release.emotion, emotion)
      assert.deepEqual(
        release.permissions.map((p) => p.id),
        loadCase('gp-002').persona.opening_facts,
      )
      assert.equal(decide(state, '', [], true).emotion, emotion)
    }
  } finally {
    if (before === undefined) delete process.env.PATIENT_OPENING
    else process.env.PATIENT_OPENING = before
  }
})
