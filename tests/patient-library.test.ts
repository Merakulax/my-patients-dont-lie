import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { caseChoices } from '../src/components/start/case-catalog'
import { casePortrait } from '../src/components/start/cases'
import { decide, loadCase } from '../src/engine'
import { decideVoice } from '../src/engine/disclosure'
import { addTurn, snapshot, type Session } from '../src/server/records'
import { callSettings } from '../src/server/realtime'

test('each new patient can answer their debrief prompts and grants the same opening facts to voice', () => {
  const choices = caseChoices()
  assert.equal(choices.length, 4)
  for (const choice of choices.slice(1)) {
    const c = loadCase(choice.caseId)
    const state = { seed: 'library', caseId: c.case_id }
    assert.equal(choice.length.findings, c.facts.length)
    for (const emotion of [
      'neutral',
      'guarded',
      'concerned',
      'relieved',
    ] as const) {
      assert.ok(existsSync(join('public', casePortrait(c.case_id, emotion))))
    }
    for (const fact of c.facts) {
      const { matches } = decide(state, fact.debrief_hint, [])
      const ask = matches.find((m) => m.id === fact.id)?.ask
      assert.ok(
        ask === 'specific' || (fact.difficulty < 4 && ask === 'direct'),
        fact.debrief_hint,
      )
    }
    const voice = decideVoice(state, 'What brought you in today?', [], false, {
      question: 'What brought you in today?',
      mode: 'inquiry',
      topics: [{ topic: 'presenting_story', specificity: 'open' }],
    })
    assert.deepEqual(
      voice.release.permissions.map((p) => p.id),
      c.persona.opening_facts,
    )
    const settings = callSettings(c)
    assert.equal(settings.audio.output.voice, c.persona.voice.name)
    assert.ok(
      settings.audio.input.transcription.prompt.includes(c.demographics.name),
    )
  }
})

test('an archived interview still answers with the identity in its original history', () => {
  const s: Session = JSON.parse(
    readFileSync('tests/fixtures/session-before-case-files.json', 'utf8'),
  )
  s.endedAt = null
  assert.equal(s.state.caseId, undefined)
  const turn = addTurn(s, 'who', 'What is your full name?', 'typed')
  assert.match(turn.say, /Berger, Thomas/)
  assert.equal(snapshot(s).caseId, s.profile)
})

test('a custom default remains selectable when the shipped cases are absent', () => {
  const directory = mkdtempSync(join(tmpdir(), 'custom-library-'))
  const custom = JSON.parse(readFileSync('cases/imai.json', 'utf8'))
  custom.case_id = 'external'
  writeFileSync(join(directory, 'external.json'), JSON.stringify(custom))
  const beforeDir = process.env.CASES_DIR
  const beforeDefault = process.env.DEFAULT_CASE_ID
  try {
    process.env.CASES_DIR = directory
    process.env.DEFAULT_CASE_ID = custom.case_id
    assert.deepEqual(
      caseChoices().map((c) => c.caseId),
      ['external'],
    )
  } finally {
    if (beforeDir === undefined) delete process.env.CASES_DIR
    else process.env.CASES_DIR = beforeDir
    if (beforeDefault === undefined) delete process.env.DEFAULT_CASE_ID
    else process.env.DEFAULT_CASE_ID = beforeDefault
  }
})
