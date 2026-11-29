import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createPatient, decide, loadCase } from '../src/engine'
import { validateCase } from '../src/engine/case/validate'
import { decideVoice } from '../src/engine/disclosure'
import { openingEmotion, openingGuidance } from '../src/engine/opening'

const ids = ['gp-001', 'gp-002', 'gp-003', 'gp-004', 'cardio-001-berger']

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
      assert.equal(
        release.guidance,
        openingGuidance(
          loadCase('gp-002'),
          style === 'classic' ? 'classic' : 'short',
        ),
      )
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

test('without short_opening_guidance the short opening builds on opening_guidance', () => {
  const c = loadCase('gp-003')
  const plain = {
    ...c,
    persona: {
      ...c.persona,
      voice: { ...c.persona.voice, short_opening_guidance: undefined },
    },
  }
  const g = openingGuidance(plain, 'short')
  assert.ok(g.startsWith(c.persona.voice.opening_guidance))
  assert.match(g, /two short sentences/)
})

test('an empty short_opening_guidance is rejected', () => {
  const file = JSON.parse(readFileSync('cases/addo.json', 'utf8'))
  file.persona.voice.short_opening_guidance = ''
  assert.ok(
    validateCase(file).some((e) => e.includes('short_opening_guidance')),
  )
})

test('the short opening names every part of the opening facts', () => {
  const needed: Record<string, RegExp[]> = {
    'gp-001': [/tightness/, /middle of your chest/, /Tuesday/],
    'gp-002': [/wheez|whistl/, /stop playing/],
    'gp-003': [/spun/, /washing line/],
    'gp-004': [/reading to your daughter/, /headache/],
  }
  for (const [id, parts] of Object.entries(needed)) {
    const g = openingGuidance(loadCase(id), 'short')
    for (const part of parts) assert.match(g, part, id)
  }
})

test('the short opening starts like a visit, with a hello and the complaint', () => {
  for (const id of ['gp-002', 'gp-003', 'gp-004']) {
    const c = loadCase(id)
    const g = openingGuidance(c, 'short')
    assert.match(g, /quick hello/)
    assert.doesNotMatch(g, /Lead with your attitude/)
    assert.match(c.opening_line, /^(?:Hi|Hello)\b/, id)
    // "This time" points at an earlier visit the student never saw.
    assert.doesNotMatch(c.opening_line + g, /this time|notes?\b/i, id)
  }
})
