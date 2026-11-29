import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { createPatient } from '../src/engine'
import { loadCase } from '../src/engine/case/load'
import {
  decideVoice,
  HELD_BACK_GUIDANCE,
  semanticParameters,
  UNKNOWN_DETAIL_GUIDANCE,
  type SemanticIntent,
} from '../src/engine/disclosure'

const cases = readdirSync('cases')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`cases/${f}`, 'utf8')).case_id as string)

function voice(
  caseId: string,
  question: string,
  topics: SemanticIntent['topics'],
) {
  return decideVoice(createPatient('sleep', caseId), question, [], false, {
    question,
    mode: 'inquiry',
    topics,
  }).release
}

// Turns from a Room 2 voice session where the classifier answered "other" and
// the patient denied facts the case holds.
test('a sleep question the classifier files as other still reaches the night cough', () => {
  const release = voice(
    'gp-002',
    'Good Iman, were you able to sleep at all ?',
    [{ topic: 'other', specificity: 'direct' }],
  )
  assert.deepEqual(
    release.permissions.map((p) => [p.id, p.kind]),
    [['assoc.night', 'revealed']],
  )
  assert.notEqual(release.guidance, UNKNOWN_DETAIL_GUIDANCE)
})

test('a general medical history question the classifier files as other reaches hay fever', () => {
  const release = voice('gp-002', 'hm, do you have a medical history?', [
    { topic: 'other', specificity: 'direct' },
  ])
  assert.deepEqual(
    release.permissions.map((p) => p.id),
    ['pmh.hay_fever'],
  )
})

test('sleep, night and waking questions reach the night symptom in every case that has one', () => {
  const expected: Record<string, string> = {
    'gp-002': 'assoc.night',
  }
  for (const id of cases) {
    const night = loadCase(id).facts.find((f) => f.topic === 'symptoms_at_rest')
    if (night) expected[id] = night.id
  }
  assert.ok(Object.keys(expected).length >= 3)
  for (const [id, fact] of Object.entries(expected))
    for (const question of [
      'Were you able to sleep at all?',
      'Does it wake you up at night?',
      'Has it ever woken you?',
      'How are your nights?',
    ]) {
      const release = voice(id, question, [
        { topic: 'other', specificity: 'direct' },
      ])
      assert.ok(
        release.permissions.some((p) => p.id === fact),
        `${id}: ${question}`,
      )
    }
})

test('the classifier is told which topic holds sleep and medical history', () => {
  const describe = (id: string) =>
    (
      semanticParameters(loadCase(id)).properties.topics as {
        description: string
      }
    ).description
  assert.match(describe('gp-002'), /being woken up are night_cough\b/)
  assert.match(describe('gp-002'), /other conditions is allergic_history\b/)
  assert.match(describe('gp-001'), /being woken up are symptoms_at_rest\b/)
  assert.match(describe('gp-001'), /other conditions is medical_history\b/)
  for (const id of cases) assert.doesNotMatch(describe(id), /are \.|is \./)
})

// Cases whose cues are written as questions; gp-001 and cardio-001 keep short labels.
test('asking any fact by its own cue question never gets the "not that I know of" brief', () => {
  for (const id of cases) {
    const patientCase = loadCase(id)
    if (!patientCase.facts.every((f) => /^[A-Z]/.test(f.cue))) continue
    for (const fact of patientCase.facts) {
      const question = fact.specific_cue ?? `${fact.cue}?`
      const release = voice(id, question, [])
      assert.notEqual(
        release.guidance,
        UNKNOWN_DETAIL_GUIDANCE,
        `${id} ${fact.id}: ${question}`,
      )
    }
  }
})

test('a subject outside the case keeps the honest "not that I know of" brief', () => {
  for (const id of cases) {
    const release = voice(id, 'Have you ever had a kidney stone?', [
      { topic: 'other', specificity: 'direct' },
    ])
    assert.equal(release.permissions.length, 0, id)
    assert.equal(release.guidance, UNKNOWN_DETAIL_GUIDANCE, id)
  }
})

test('a fact the patient holds back is never denied', () => {
  // Sweating is difficulty 3: with this seed a direct question does not unlock it.
  const question = 'Any sweating or nausea?'
  const { release } = decideVoice(
    createPatient('x', 'gp-001'),
    question,
    [],
    false,
    {
      question,
      mode: 'inquiry',
      topics: [{ topic: 'perspiration', specificity: 'direct' }],
    },
  )
  assert.equal(release.permissions.length, 0)
  assert.equal(release.guidance, HELD_BACK_GUIDANCE)
  assert.doesNotMatch(release.guidance, /not that I know of/i)
})
