import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { debugEnabled, debugView } from '../src/server/debug'
import { addTurn, createSession, type Session } from '../src/server/records'
import { GET } from '../src/app/api/sessions/[...parts]/route'

function textSession() {
  process.env.SESSION_DATA_DIR = mkdtempSync(join(tmpdir(), 'rounds-debug-'))
  const created = createSession('text')
  addTurn(created.s, 'ask-1', 'Any allergies?', 'typed')
  return created
}

test('debugView of a text session shows decisions and no audio timings', () => {
  const { s } = textSession()
  const view = debugView(s)
  assert.equal(view.session.id, s.id)
  assert.equal(view.session.seed, s.state.seed)
  assert.equal(view.session.model, null)
  assert.equal(view.turns.length, 2)
  const t = view.turns[1]
  assert.equal(t.question, 'Any allergies?')
  assert.equal(t.intent, null)
  assert.equal(t.audit, null)
  assert.deepEqual(t.permissions, [])
  assert.ok(t.matches.length > 0)
  assert.ok(t.matches.every((m) => m.ask !== 'none'))
  assert.equal(t.timings.audioStarted, null)
  assert.equal(t.timings.speakMs, null)
  assert.equal(t.timings.latencyMs, null)
  assert.equal(t.timings.delivered, null)
  assert.equal(typeof t.timings.gateMs, 'number')
})

test('debugView of a voice session reports timings since session start', () => {
  const { s } = textSession()
  const base = s.turns[1]
  const voice: Session = {
    ...s,
    mode: 'voice',
    model: 'rt',
    transcriptionModel: 'tr',
    startedAt: 1000,
    turns: [
      {
        ...base,
        id: 'v1',
        input: 'voice',
        status: 'delivered',
        createdAt: 2000,
        approvedAt: 2150,
        streamStartedAt: 2600,
        heardAt: 2700,
        deliveredAt: 2700,
        latencyMs: 640,
        inputTranscript: { status: 'completed', text: 'Any allergies?' },
        intentSource: 'realtime',
        decisionQuestionSource: 'speech_transcript',
        intent: {
          question: 'Any allergies?',
          mode: 'inquiry',
          topics: [],
        },
        release: {
          action: 'respond',
          emotion: 'neutral',
          guidance: 'Be brief.',
          permissions: [
            {
              id: 'allergy.penicillin',
              kind: 'revealed',
              meaning: 'x',
              volunteered: false,
            },
          ],
        },
        outputTranscript: 'Penicillin.',
        audit: {
          status: 'verified',
          model: 'm',
          supported: [],
          deviations: ['d'],
        },
      },
      {
        ...base,
        id: 'v2',
        input: 'voice',
        status: 'interrupted',
        createdAt: 3000,
        approvedAt: undefined,
        deliveredAt: null,
      },
    ],
  }
  const [a, b] = debugView(voice).turns
  assert.deepEqual(a.timings, {
    speechEnd: 1000,
    decided: 1150,
    audioStarted: 1600,
    heard: 1700,
    delivered: 1700,
    gateMs: 150,
    speakMs: 450,
    latencyMs: 640,
  })
  assert.equal(a.guidance, 'Be brief.')
  assert.deepEqual(a.permissions, [
    { id: 'allergy.penicillin', kind: 'revealed', meaning: 'x' },
  ])
  assert.deepEqual(a.audit, {
    status: 'verified',
    supported: [],
    deviations: ['d'],
  })
  assert.equal(a.intentSource, 'realtime')
  assert.equal(a.outputTranscript, 'Penicillin.')
  assert.deepEqual(b.timings, {
    speechEnd: 2000,
    decided: null,
    audioStarted: null,
    heard: null,
    delivered: null,
    gateMs: null,
    speakMs: null,
    latencyMs: null,
  })
})

test('the debug route answers 404 unless ROUNDS_DEBUG=1', async () => {
  const { s, token } = textSession()
  const call = (cookie = token) =>
    GET(
      new NextRequest('http://localhost/api/sessions/' + s.id + '/debug', {
        headers: { cookie: 'patient_session=' + cookie },
      }),
      { params: Promise.resolve({ parts: [s.id, 'debug'] }) },
    )
  delete process.env.ROUNDS_DEBUG
  assert.equal(debugEnabled(), false)
  assert.equal((await call()).status, 404)
  process.env.ROUNDS_DEBUG = '1'
  try {
    assert.equal(debugEnabled(), true)
    const res = await call()
    assert.equal(res.status, 200)
    assert.equal((await res.json()).session.id, s.id)
    assert.equal((await call('wrong')).status, 404)
  } finally {
    delete process.env.ROUNDS_DEBUG
  }
})
