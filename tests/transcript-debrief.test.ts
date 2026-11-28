import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import test from 'node:test'
import { Debrief } from '../src/components/debrief'
import { createPatient, decide, loadCase } from '../src/engine'
import { evaluate } from '../src/scoring'
import type { VisibleTurn } from '../src/shared/session'

const rudi = { name: 'Rudi Kappel', age: 56 }
const question =
  'Hello, Mr Kappel, my name is Dr Lee. Are you allergic to medicines?'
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
    createElement(Debrief, {
      report,
      id: 'example',
      patient: rudi,
      reset() {},
    }),
  )
}

test('a clear audio question earns inquiry credit when its patient reply is cut short', () => {
  const question =
    'Could you describe what the tightness in your chest feels like?'
  const item = {
    ...turn,
    question,
    inputTranscript: {
      status: 'completed' as const,
      text: 'Could you describe this test?',
    },
    decisionQuestionSource: 'realtime_audio' as const,
    decision: decide(createPatient('cut-short'), question, []),
    status: 'interrupted' as const,
    deliveredAt: null,
    say: '',
    audit: {
      status: 'pending' as const,
      model: 'test',
      supported: [],
      deviations: [],
    },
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
  assert.ok(html.includes('Rudi understood'))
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
  assert.doesNotMatch(render(report), /Rudi understood/)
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
  assert.doesNotMatch(render(report), /Rudi understood/)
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
    assert.match(render(duplicated), /Rudi understood/)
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
    createElement(Debrief, {
      report,
      id: 'example',
      patient: rudi,
      sessionTurns,
      reset() {},
    }),
  )
  assert.match(html, /No speech recognized/)
  assert.match(html, /No completed patient reply/)
  assert.match(html, /Patient reply interrupted/)
  assert.match(html, /Model interpretation/)
  assert.doesNotMatch(html, /Rudi understood/)
})

test('the evidence list never shows an interrupted or unverified reply as a confirmed quote', () => {
  const report = evaluate([turn], 0, 3)
  const found = report.facts.find((f) => f.id === 'allergy.penicillin')!
  assert.ok(found.revealedAt !== null && found.patientWords)
  const words = found.patientWords!
  assert.ok(render(report).includes('“' + words + '”'))
  for (const status of [
    'interrupted',
    'unverified',
    'playback_unconfirmed',
  ] as const) {
    const sessionTurns: VisibleTurn[] = [
      { ...turn, text: '', emotion: 'neutral', status },
    ]
    const html = renderToStaticMarkup(
      createElement(Debrief, {
        report,
        id: 'example',
        patient: rudi,
        sessionTurns,
        reset() {},
      }),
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

function audited(n: number, say: string, part: number, asked: string) {
  const id = 'allergy.penicillin'
  return {
    ...turn,
    id: 't' + n,
    createdAt: n,
    deliveredAt: n,
    question: asked,
    say,
    audit: {
      model: 'fixture',
      status: 'verified' as const,
      supported: [{ id, part, quote: say }],
      deviations: [],
    },
  }
}
const section = (html: string, id: string) =>
  html.slice(html.indexOf('id="' + id + '"'))
// The findings by skill, up to the full transcript below them.
const areas = (html: string) =>
  section(html, 'db-areas').split('db-transcript')[0]

test('a finding built from two turns shows each quote under its own turn', () => {
  const first = 'Penicillin and I do not get along.'
  const second = 'As a kid I came out in a rash.'
  const report = evaluate(
    [
      audited(1, first, 0, 'Do you have any allergies?'),
      audited(2, second, 1, 'What happened when you took it?'),
    ],
    0,
    10,
  )
  const fact = report.facts.find((f) => f.id === 'allergy.penicillin')!
  assert.equal(fact.sources?.length, 2)
  const html = areas(render(report))
  const groups = html.split('db-evidence-turn').slice(1)
  const one = groups.find((g) => g.includes('Turn 1'))!
  const two = groups.find((g) => g.includes('Turn 2'))!
  assert.ok(one.includes('Do you have any allergies?'))
  assert.ok(one.includes(first) && !one.includes(second))
  assert.ok(one.includes(fact.sources![0].meaning))
  assert.ok(two.includes('What happened when you took it?'))
  assert.ok(two.includes(second) && !two.includes(first))
  assert.ok(two.includes(fact.sources![1].meaning))
})

test('a partly disclosed finding shows what was heard and what is missing under its skill', () => {
  const say = 'Penicillin and I do not get along.'
  const report = evaluate(
    [audited(1, say, 0, 'Do you have any allergies?')],
    0,
    10,
  )
  const fact = report.facts.find((f) => f.id === 'allergy.penicillin')!
  assert.equal(fact.status, 'partially_disclosed')
  const html = render(report)
  const missed = areas(html).slice(areas(html).indexOf('Opportunities'))
  assert.ok(missed.includes('Partially disclosed (1/2)'))
  assert.ok(missed.includes('“' + say + '”'))
  assert.ok(missed.includes('Turn 1'))
  assert.ok(missed.includes(fact.sources![0].meaning))
  assert.deepEqual(fact.missing, [loadCase().byId.get(fact.id)!.parts![1]])
  assert.ok(missed.includes('Still missing</b> ' + fact.missing![0]))
})

test('an accepted deflection shows the patient’s words with a follow-up nudge', () => {
  const question = 'Do you smoke?'
  const say = 'Now and then.'
  const base = audited(1, say, 0, question)
  const item = {
    ...base,
    decision: {
      ...decide(createPatient('deflect'), question, []),
      lines: [
        {
          id: 'soc.smoking',
          kind: 'deflected' as const,
          text: say,
          volunteered: false,
        },
      ],
    },
    audit: { ...base.audit, supported: [] },
  }
  const report = evaluate([item], 0, 10)
  const fact = report.facts.find((f) => f.id === 'soc.smoking')!
  assert.equal(fact.status, 'smoking_acknowledged')
  const html = render(report)
  const missed = areas(html).slice(areas(html).indexOf('Opportunities'))
  assert.ok(missed.includes('“' + say + '”'))
  assert.ok(missed.includes(fact.label))
  assert.match(missed, /The patient hinted at this\. Follow up next time\./)
  // The status chip explains itself.
  assert.match(missed, /aria-label="About Smoking acknowledged/)
})

test('the debrief uses the patient’s first name and only the steps that exist', () => {
  const item = {
    ...turn,
    inputTranscript: { status: 'completed' as const, text: transcriptText },
  }
  const html = renderToStaticMarkup(
    createElement(Debrief, {
      report: evaluate([item], 0, 3),
      id: 'example',
      patient: { name: 'Maria Lopez', age: 40 },
      reset() {},
    }),
  )
  assert.match(html, /Maria understood/)
  assert.doesNotMatch(html, /Rudi understood|Rudi’s|<b>Rudi/)
  assert.doesNotMatch(html, /Your findings|Your conclusion/)
})
