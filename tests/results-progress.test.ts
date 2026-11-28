import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import test from 'node:test'
import { Debrief } from '../src/components/debrief'
import { skillsHeading } from '../src/components/debrief/reveal'
import { Reveal, takeaways } from '../src/components/debrief/reveal'
import { summarize } from '../src/components/debrief/summary'
import { createPatient, decide } from '../src/engine'
import { evaluate } from '../src/scoring'
import {
  applySession,
  baseModel,
  SKILLS,
  type SessionChange,
} from '../src/student/model'

const questions = [
  'Hello, I am Dr Lee. What brings you in today?',
  'Can you tell me more about the chest pain?',
  'Are you allergic to any medicines?',
  'Do you smoke?',
]
const turns = questions.map((question, i) => {
  const decision = decide(createPatient('results'), question, [])
  return {
    id: 't' + i,
    input: 'typed' as const,
    question,
    decision,
    say: decision.say,
    createdAt: i * 10,
    deliveredAt: i * 10 + 1,
  }
})
const report = evaluate(turns, 0, 60)
const model = applySession(baseModel(), report, 's1', 'gp-001-full')
const change = model.history[0]
const next = {
  portrait: '/patient/03/neutral.webp',
  title: 'Room 3 · Medium · 5 minutes',
  skill: "Patient's perspective",
  weakest: true,
}

function render(props: Record<string, unknown>) {
  return renderToStaticMarkup(
    createElement(Debrief, {
      report,
      id: 's1',
      patient: { name: 'Rudi Kappel', age: 56 },
      reset() {},
      ...props,
    }),
  )
}

const ids = SKILLS.map((s) => s.id)

test('the heading counts the skills that rose', () => {
  const mk = (deltas: number[]): SessionChange => ({
    sessionId: 'x',
    lessonId: 'y',
    at: 0,
    changes: deltas.map((d, i) => ({
      skill: ids[i],
      before: 30,
      after: 30 + d,
      evidence: 50,
      reasons: [],
    })),
  })
  assert.equal(skillsHeading(mk([5, 2, 1, 3, 0, -1])), '4 skills grew')
  assert.equal(skillsHeading(mk([5, 0, 0, 0, 0, 0])), '1 skill grew')
  assert.equal(skillsHeading(mk([0, 0, 0, 0, 0, 0])), 'Your skills held steady')
  // A drop is never called steady.
  assert.equal(
    skillsHeading(mk([0, 0, -2, 0, 0, 0])),
    '1 skill dipped this time',
  )
  assert.equal(
    skillsHeading(mk([0, -4, -2, 0, 0, 0])),
    '2 skills dipped this time',
  )
})

test('the debrief top shows rings, skills with names and the next lesson', () => {
  const html = render({ change, levels: model.levels, next, onNext() {} })
  assert.match(html, /This session/)
  assert.match(
    html,
    /Overall is 70% history, 20% communication and 10% efficiency/,
  )
  assert.match(
    html,
    new RegExp(`aria-label="Overall ${report.overall} percent`),
  )
  assert.match(html, /Your skills after this session/)
  for (const s of SKILLS)
    assert.ok(html.includes(s.name.replace("'", '&#x27;')))
  assert.match(html, /Start next case/)
  assert.match(html, /Room 3 · Medium · 5 minutes/)
  assert.match(html, /your biggest room to grow/)
  assert.doesNotMatch(html, /New interview/)
  assert.doesNotMatch(html, /Findings uncovered|db-totals/)
  assert.match(html, /New-onset stable angina pectoris/)
  assert.match(html, /Tick marks your previous level/)
  // Internal skill ids never reach the page text.
  const text = html.replace(/<[^>]+>/g, ' ')
  for (const id of ['red_flags', 'rapport', 'structure'])
    assert.doesNotMatch(text, new RegExp(`\\b${id}\\b`))
})

test('an old session without a model entry shows only the rings', () => {
  const html = render({ levels: model.levels, next, onNext() {} })
  assert.match(html, /This session/)
  assert.doesNotMatch(html, /Your skills/)
})

test('a session too short to judge says so and shows the unchanged levels', () => {
  const short = evaluate(turns.slice(0, 2), 0, 20)
  const html = renderToStaticMarkup(
    createElement(Debrief, {
      report: short,
      id: 's2',
      reset() {},
      levels: baseModel().levels,
      next,
      onNext() {},
    }),
  )
  assert.match(
    html,
    /Too short to update your skills. Ask at least three questions./,
  )
})

test('the reveal opens on the rings with next and skip', () => {
  const html = renderToStaticMarkup(
    createElement(Reveal, {
      report,
      patient: { name: 'Rudi Kappel', age: 56 },
      change,
      onDone() {},
    }),
  )
  assert.match(html, /Interview complete/)
  assert.match(html, /Continue/)
  assert.match(html, />Skip</)
  const noSkills = renderToStaticMarkup(
    createElement(Reveal, {
      report,
      patient: { name: 'Rudi Kappel', age: 56 },
      change: undefined,
      onDone() {},
    }),
  )
  assert.match(noSkills, /Continue/)
  assert.match(noSkills, /aria-label="Step 1 of 4"/)
})

test('takeaways give one strength and at most two gaps with a question', () => {
  const cards = takeaways(report, change, summarize(report))
  assert.ok(cards.length <= 3)
  const gaps = cards.filter((c) => c.kind === 'gap')
  assert.ok(gaps.length >= 1 && gaps.length <= 2)
  const first = summarize(report).missedFacts[0]
  // A gap leads with the question; the hidden finding is only the fold.
  assert.notEqual(gaps[0].title, first.truth)
  assert.equal(gaps[0].missed, first.truth)
  // The topic is the skill name, never the report's group ("Red flags").
  assert.ok(SKILLS.some((k) => k.name === gaps[0].topic))
  assert.ok(gaps.every((g) => g.topic !== 'Red flags'))
  assert.ok(gaps.every((g) => g.title.length > 0))
})
