import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import test from 'node:test'
import { Debrief } from '../src/components/debrief'
import { createPatient, decide } from '../src/engine'
import { evaluate } from '../src/scoring'
import type { VisibleTurn } from '../src/shared/session'

const question =
  'Hello, Mr Berger, my name is Dr Lee. Are you allergic to medicines?'
const decision = decide(createPatient('transcript-review'), question, [])
const turn = {
  id: 'spoken',
  input: 'voice' as const,
  question,
  decision,
  say: decision.say,
  createdAt: 1,
  deliveredAt: 2,
}
const transcriptText =
  'Hello Mr. Turner, my name is Dr. Lee. Are you allergic to medicines?'
function render(report: ReturnType<typeof evaluate>) {
  return renderToStaticMarkup(
    createElement(Debrief, { report, id: 'example', reset() {} }),
  )
}

test('a clear audio question earns inquiry credit when its patient reply is cut short', () => {
  const question = 'Could you describe what the tightness in your chest feels like?'
  const item = {
    ...turn,
    question,
    inputTranscript: { status: 'completed' as const, text: 'Could you describe this test?' },
    decisionQuestionSource: 'realtime_audio' as const,
    decision: decide(createPatient('cut-short'), question, []),
    status: 'interrupted' as const,
    deliveredAt: null,
    say: '',
    audit: { status: 'pending' as const, model: 'test', supported: [], deviations: [] },
  }
  const report = evaluate([item], 0, 3)
  const finding = report.facts.find((f) => f.id === 'hpi.character')!
  assert.equal(finding.status, 'asked_unanswered')
  assert.equal(finding.disclosureFraction, 0)
  assert.deepEqual(finding.sources, [])
  assert.equal(finding.patientTurnId, null)
  assert.equal(report.timeline[0].question, item.inputTranscript.text)
  assert.equal(report.timeline[0].interpretation, question)
})

test('a transcribed turn shows the student wording separately from what guided the reply', () => {
  const item = {
    ...turn,
    inputTranscript: { status: 'completed' as const, text: transcriptText },
  }
  const report = evaluate([item], 0, 3)
  const [entry] = report.timeline
  assert.equal(entry.question, transcriptText)
  assert.equal(entry.questionLabel, 'Speech transcript')
  assert.equal(entry.interpretation, question)
  assert.equal(
    report.facts.find((f) => f.id === 'allergy.penicillin')?.question,
    transcriptText,
  )
  assert.equal(
    report.dimensions.find((d) => d.name === 'Opening')?.evidence[0],
    turn.id,
  )
  assert.equal(item.question, question)
  const html = render(report)
  assert.ok(html.includes(transcriptText))
  assert.ok(html.includes('Thomas understood'))
  assert.ok(html.includes(question))
})

test('punctuation, case and spacing do not produce duplicate accounts of speech', () => {
  const item = {
    ...turn,
    inputTranscript: {
      status: 'completed' as const,
      text: 'Uh, ' + question.toUpperCase().replaceAll(',', ''),
    },
  }
  const report = evaluate([item], 0, 3)
  assert.equal(report.timeline[0].interpretation, undefined)
  assert.equal(report.timeline[0].question, item.inputTranscript.text)
  assert.doesNotMatch(render(report), /Thomas understood/)
})

test('failed or unfinished transcription never quotes a guess as the clinician’s words', () => {
  for (const status of ['failed', 'pending'] as const) {
    const item = {
      ...turn,
      inputTranscript: { status, text: 'partial result' },
    }
    const report = evaluate([item], 0, 3)
    assert.equal(report.timeline[0].question, '')
    assert.equal(report.timeline[0].interpretation, question)
    assert.equal(report.timeline[0].inputTranscriptStatus, status)
    assert.equal(
      report.facts.find((f) => f.id === 'allergy.penicillin')?.question,
      null,
    )
    assert.match(render(report), /Speech transcript unavailable/)
    assert.doesNotMatch(render(report), /partial result/)
  }
})

test('historical interpretations retain their legacy label and report shape', () => {
  const report = evaluate([turn], 0, 3)
  const [entry] = report.timeline
  assert.equal(entry.questionLabel, 'Spoken question (paraphrase)')
  assert.equal(entry.question, question)
  assert.equal('interpretation' in entry, false)
  assert.equal('inputTranscriptStatus' in entry, false)
  assert.match(render(report), /Model interpretation/)
})

test('speech without a planned reply remains visible without adding communication or clinical evidence', () => {
  const item = {
    ...turn,
    question: '',
    deliveredAt: null,
    say: '',
    decision: {
      ...decision,
      say: '',
      matches: [],
      lines: [],
      events: [],
      isQuestion: false,
    },
    inputTranscript: {
      status: 'completed' as const,
      text: 'Sorry, can you hear me?',
    },
  }
  const report = evaluate([item], 0, 3)
  assert.equal(report.metrics.questions, 0)
  assert.equal(report.disclosureCoverage, 0)
  assert.equal(report.timeline[0].question, item.inputTranscript.text)
  assert.equal(report.timeline[0].interpretation, undefined)
  assert.ok(render(report).includes(item.inputTranscript.text))
})

test('the case tool’s distinct reading is visible only when it classified a supplied speech transcript', () => {
  const item = {
    ...turn,
    question: 'Do you drink?',
    inputTranscript: { status: 'completed' as const, text: 'Do you drink?' },
    decisionQuestionSource: 'speech_transcript' as const,
    intent: { question: 'Do you smoke?' },
  }
  const report = evaluate([item], 0, 3)
  assert.equal(report.timeline[0].question, 'Do you drink?')
  assert.equal(report.timeline[0].interpretation, undefined)
  assert.equal(report.timeline[0].gateInterpretation, 'Do you smoke?')
  assert.match(render(report), /The case tool understood/)
  assert.doesNotMatch(render(report), /Thomas understood/)
  for (const gateQuestion of [item.question.toUpperCase(), transcriptText]) {
    const duplicated = evaluate(
      [
        {
          ...item,
          inputTranscript: { status: 'completed', text: transcriptText },
          intent: { question: gateQuestion },
        },
      ],
      0,
      3,
    )
    assert.equal('gateInterpretation' in duplicated.timeline[0], false)
    assert.match(render(duplicated), /Thomas understood/)
  }
  const { decisionQuestionSource: _source, ...earlier } = item
  assert.equal(
    'gateInterpretation' in evaluate([earlier], 0, 3).timeline[0],
    false,
  )
})

test('the transcript identifies unanswered speech and distinguishes it from an interrupted patient reply', () => {
  const statuses = ['unanswered', 'no_speech', 'interrupted'] as const
  const items = statuses.map((status, i) => ({
    ...turn,
    id: 'input-' + i,
    say: '',
    deliveredAt: null,
    question: status === 'no_speech' ? 'A previous question' : 'Okay.',
    inputTranscript: {
      status: 'completed' as const,
      text: status === 'no_speech' ? '' : 'Okay.',
    },
  }))
  const report = evaluate(items, 0, 3)
  const sessionTurns: VisibleTurn[] = items.map((t, i) => ({
    ...t,
    text: '',
    emotion: 'neutral',
    status: statuses[i],
  }))
  const html = renderToStaticMarkup(
    createElement(Debrief, { report, id: 'example', sessionTurns, reset() {} }),
  )
  assert.match(html, /No speech recognized/)
  assert.match(html, /No completed patient reply/)
  assert.match(html, /Patient reply interrupted/)
  assert.match(html, /Model interpretation/)
  assert.doesNotMatch(html, /Thomas understood/)
})

test('the evidence list never shows an interrupted or unverified reply as a confirmed quote', () => {
  const report = evaluate([turn], 0, 3)
  const found = report.facts.find((f) => f.id === 'allergy.penicillin')!
  assert.ok(found.revealedAt !== null && found.patientWords)
  const words = found.patientWords!
  assert.ok(render(report).includes('“' + words + '”'))
  for (const status of ['interrupted', 'unverified', 'playback_unconfirmed'] as const) {
    const sessionTurns: VisibleTurn[] = [
      { ...turn, text: '', emotion: 'neutral', status },
    ]
    const html = renderToStaticMarkup(
      createElement(Debrief, { report, id: 'example', sessionTurns, reset() {} }),
    )
    assert.ok(!html.includes('“' + words + '”'), status)
  }
})

test('the full transcript is available for a text interview', () => {
  const html = render(evaluate([{ ...turn, input: 'typed' as const }], 0, 3))
  assert.match(html, /Full transcript/)
  assert.match(html, /Typed question/)
  assert.match(html, /aria-label="Progress"/)
})
