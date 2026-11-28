import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import WebSocket from 'ws'
import { createPatient, decide, type HistoryTurn } from '../src/engine'
import type { Release } from '../src/engine/disclosure'
import { evaluate } from '../src/scoring'
import type { SpeechAudit } from '../src/scoring/claims'
import { body } from '../src/server/http'
import { handleVoiceEvent } from '../src/server/realtime'
import {
  addTurn,
  confirm,
  createSession,
  hasWords,
  readSession,
  RequestError,
  save,
} from '../src/server/records'
import { reviewTurn } from '../src/server/turn-review'

function dataDir() {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'review-fixes-'))
}

test('a punctuation-only caption is empty and never starts a gate response', () => {
  assert.equal(hasWords('...'), false)
  assert.equal(hasWords('  '), false)
  assert.equal(hasWords(undefined), false)
  assert.equal(hasWords('Ok'), true)
  assert.equal(hasWords('3'), true)
  dataDir()
  const { s } = createSession('voice')
  const sent: { type: string }[] = []
  const link: Parameters<typeof handleVoiceEvent>[1] = {
    sessionId: s.id,
    call: 'test',
    started: true,
    ready: Promise.resolve(),
    seen: new Set(),
    socket: {
      readyState: WebSocket.OPEN,
      send: (msg: string) => sent.push(JSON.parse(msg)),
    } as unknown as WebSocket,
    ttl: setTimeout(() => {}, 1).unref(),
  }
  const receive = (event: Parameters<typeof handleVoiceEvent>[2]) =>
    handleVoiceEvent(s.id, link, event)
  receive({ type: 'input_audio_buffer.speech_started', item_id: 'mic' })
  receive({ type: 'input_audio_buffer.speech_stopped', item_id: 'mic' })
  receive({ type: 'input_audio_buffer.committed', item_id: 'mic' })
  receive({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'mic',
    transcript: '...',
  })
  assert(!sent.some((e) => e.type === 'response.create'))
  assert.equal(link.current, undefined)
})

const release: Release = {
  action: 'respond',
  emotion: 'neutral',
  guidance: 'Answer briefly.',
  permissions: [],
}

test('reviews of one session run in turn order, so a later review sees the earlier result', async () => {
  dataDir()
  const { s } = createSession('voice')
  for (const [id, say] of [
    ['one', 'Penicillin is the one.'],
    ['two', 'I came out in a rash.'],
  ]) {
    const turn = addTurn(s, id, 'Any allergies?', 'voice')
    turn.release = release
    turn.say = turn.outputTranscript = say
    turn.audit = {
      model: 'fixture',
      status: 'unavailable',
      supported: [],
      deviations: [],
    }
    confirm(s, turn)
  }
  save(s)
  const seen: string[][] = []
  const verified = (quote: string) => ({
    audit: {
      model: 'fixture',
      status: 'verified' as const,
      supported: [{ id: 'allergy.penicillin', part: 0, quote }],
      deviations: [],
    },
    lines: [],
  })
  let releaseFirst: () => void = () => assert.fail('first review did not start')
  const first = reviewTurn(
    s.id,
    readSession(s.id).turns[0],
    (_r, _q, transcript, established) => {
      seen.push(established)
      return new Promise((resolve) => {
        releaseFirst = () => resolve(verified(transcript))
      })
    },
  )
  const second = reviewTurn(
    s.id,
    readSession(s.id).turns[1],
    async (_r, _q, transcript, established) => {
      seen.push(established)
      return verified(transcript)
    },
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(seen.length, 1, 'the later review waits for the earlier one')
  releaseFirst()
  await Promise.all([first, second])
  assert.deepEqual(seen, [[], ['Penicillin is the one.']])
})

test('an acknowledged but never quantified smoking answer is a critical miss', () => {
  let found: (HistoryTurn & { audit: SpeechAudit }) | undefined
  for (let i = 0; i < 30 && !found; i++) {
    const state = createPatient(String(i))
    const decision = decide(state, 'Do you smoke?', [], false)
    if (decision.say === 'Now and then.')
      found = {
        id: '1',
        question: 'Do you smoke?',
        say: decision.say,
        createdAt: 1,
        deliveredAt: 2,
        decision,
        input: 'voice',
        audit: {
          model: 'fixture',
          status: 'verified',
          supported: [],
          deviations: [],
        },
      }
  }
  assert(found)
  const report = evaluate([found], 0, 10)
  const fact = report.facts.find((f) => f.id === 'soc.smoking')!
  assert.equal(fact.status, 'smoking_acknowledged')
  assert(fact.critical)
  assert(report.criticalMisses.includes(fact.truth))
})

test('a null or malformed Origin is refused with 403, not a server error', async () => {
  for (const origin of ['null', 'not a url', 'http://']) {
    const req = new Request('http://localhost/api/x', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: '{}',
    })
    await assert.rejects(
      body(req),
      (e) => e instanceof RequestError && e.status === 403,
      origin,
    )
  }
  const same = new Request('http://localhost/api/x', {
    method: 'POST',
    headers: { origin: 'http://localhost', 'content-type': 'application/json' },
    body: '{}',
  })
  assert.deepEqual(await body(same), {})
})
