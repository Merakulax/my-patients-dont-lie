import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { SpeechAudit } from '../src/scoring/claims'
import {
  addTurn,
  confirm,
  createSession,
  readSession,
  save,
  type Session,
} from '../src/server/records'
import { reviewTurn } from '../src/server/turn-review'
import { spokenResponse } from '../src/server/voice-prompts'

function startInterview(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'rounds-history-'))
  const original = process.env.SESSION_DATA_DIR
  process.env.SESSION_DATA_DIR = directory
  t.after(() => {
    if (original === undefined) delete process.env.SESSION_DATA_DIR
    else process.env.SESSION_DATA_DIR = original
    rmSync(directory, { recursive: true, force: true })
  })
  return createSession('voice').s
}

function reply(
  session: Session,
  transcript: string,
  status: SpeechAudit['status'],
  {
    played = true,
    deviations = [],
  }: { played?: boolean; deviations?: string[] } = {},
) {
  const turn = addTurn(
    session,
    String(session.turns.length),
    'Any allergies?',
    'voice',
  )
  turn.outputTranscript = transcript
  turn.audit = { model: 'local-test', status, supported: [], deviations }
  if (status === 'verified' && !deviations.length)
    turn.audit.supported.push({
      id: 'allergy.penicillin',
      part: 0,
      quote: transcript,
    })
  if (played) {
    turn.say = turn.decision.say = transcript
    confirm(session, turn)
  }
  return turn
}

test('the speaker only receives previously delivered, verified, deviation-free patient speech', (t) => {
  const session = startInterview(t)
  const known = reply(session, 'Penicillin.', 'verified')
  reply(session, 'The red tablets.', 'pending')
  reply(session, 'The blue tablets.', 'unavailable')
  reply(session, 'I am allergic to peanuts.', 'verified', {
    deviations: ['peanuts'],
  })
  const unplayed = reply(session, 'A rash when I was little.', 'verified', {
    played: false,
  })
  // Keep text present to exercise the playback check independently of the text check.
  unplayed.say = unplayed.outputTranscript!
  const next = addTurn(session, 'next', 'What happened?', 'voice')
  const prompt = spokenResponse(session, next)
  const brief = JSON.parse(prompt.input[0].content[0].text)
  assert.deepEqual(brief.previousConversation, [
    { student: known.question, patient: known.say },
    ...Array.from({ length: 4 }, () => ({ student: 'Any allergies?' })),
  ])
})

test('an end-of-interview retry reviews the turn using only evidence established before it', async (t) => {
  const session = startInterview(t)
  const known = reply(session, 'Penicillin gave me trouble.', 'verified')
  reply(session, 'I think the box was green.', 'unavailable')
  reply(session, 'A different allergy.', 'verified', {
    deviations: ['different allergy'],
  })
  reply(session, 'I had a rash.', 'verified', { played: false })
  const retry = reply(session, 'It happened years ago.', 'unavailable')
  reply(session, 'I was a child when I got that rash.', 'verified')
  session.closingAt = Date.now()
  save(session)

  let receivedHistory: string[] | undefined
  await reviewTurn(
    session.id,
    retry,
    async (_release, _question, transcript, established, model) => {
      assert.equal(transcript, retry.outputTranscript)
      receivedHistory = established
      return {
        audit: { model, status: 'verified', supported: [], deviations: [] },
        lines: [],
      }
    },
  )
  assert.deepEqual(receivedHistory, [known.say])
  assert.equal(
    readSession(session.id).turns.find((turn) => turn.id === retry.id)?.audit
      ?.status,
    'verified',
  )
})
