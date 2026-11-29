import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  CASES,
  findingGoal,
  lessonChoices,
  lessonLine,
} from '../src/components/start/cases'
import { StartScreen } from '../src/components/start/start-screen'
import { rmsLevel, smoothLevel } from '../src/components/start/use-mic-level'

const choices = CASES.map((choice) => ({
  ...choice,
  length: { minutes: 5, findings: 14, target: 8 },
  ...(choice.caseId === 'gp-001' && {
    quick: { minutes: 3, findings: 8, target: 8 },
  }),
}))
const render = (cases = choices, initialLessonId?: string) =>
  renderToStaticMarkup(
    createElement(StartScreen, {
      cases,
      phase: 'idle',
      hasSession: false,
      onStart: () => {},
      onCancel: () => {},
      initialLessonId,
    }),
  )

test('a new student is offered the first easy lesson with a goal', () => {
  const html = render()
  assert.match(html, />General practice</)
  assert.match(html, /Ready for your next patient\?/)
  assert.match(html, /No chart, no spoilers/)
  assert.match(html, />Recommended</)
  assert.match(html, /A first visit to see where you stand\./)
  assert.match(html, /Room 2<\/strong>/)
  assert.match(html, /Easy · 5 min/)
  assert.match(html, /find at least 4 of 8 target findings/)
  // One choice per other patient, the recommended one checked.
  assert.equal(html.match(/name="lesson"/g)?.length, 4)
  assert.equal(html.match(/name="lesson"[^>]*checked/g)?.length, 1)
  assert.match(html, /Or pick another room/)
  // Room 1 appears once: the short visit is closer to an easy target.
  assert.match(html, /Room 1 · short visit/)
  assert.doesNotMatch(html, /Room 1<\/strong>/)
  assert.doesNotMatch(
    html,
    /Session 1|Coach tips|name="tips"|Reset my progress/,
  )
})

test('a new student sees six named skills without numbers', () => {
  const html = render()
  assert.match(html, /Your skills/)
  assert.match(html, /Not measured yet/)
  for (const name of [
    'Exploring the complaint',
    'Warning signs',
    'Background and risks',
    'Building trust',
    'Structure and focus',
  ])
    assert.match(html, new RegExp(`${name}<`))
  assert.doesNotMatch(html, /sm-skill-level">30</)
  assert.doesNotMatch(html, /aria-label="About /)
  assert.doesNotMatch(html, /red_flags|rapport|chief_complaint|>perspective</)
  assert.equal(html.match(/sm-skill-item is-focus/g)?.length, 2)
})

test('a preselected lesson is checked instead of the recommendation', () => {
  const html = render(choices, 'gp-001-full')
  const checked = html
    .match(/<label[^]*?<\/label>/g)!
    .filter((l) => /name="lesson"[^>]*checked/.test(l))
  assert.equal(checked.length, 1)
  assert.match(checked[0], /Room 1<\/strong>/)
  assert.match(checked[0], /Trains Background and risks and Building trust/)
  assert.doesNotMatch(html, /short visit/)
})

test('the start screen names no patient, diagnosis, symptom or manner', () => {
  assert.doesNotMatch(
    render(),
    /Rudi|Kappel|Addo|Martens|Imai|Berger|angina|chest|asthma|vertigo|migraine|Matter of fact|Starts with a story|Keeps a timeline|Chooses words/i,
  )
})

test('lessons without a short visit or case are left out', () => {
  const noQuick = lessonChoices(choices.map(({ quick, ...c }) => c))
  assert.ok(!noQuick.some((l) => l.length === 'quick'))
  const only = lessonChoices([
    {
      caseId: 'other',
      portraitDir: '/patient',
      length: { minutes: 4, findings: 9, target: 6 },
    },
  ])
  assert.equal(only.length, 1)
  assert.equal(only[0].caseId, 'other')
  assert.equal(lessonLine(only[0]), 'Moderate · 4 min')
})

test('the finding goal fits the time and the case', () => {
  assert.equal(findingGoal({ minutes: 5, findings: 14 }), 4)
  assert.equal(findingGoal({ minutes: 8, findings: 28 }), 6)
  assert.equal(findingGoal({ minutes: 2, findings: 10 }), 3)
  assert.equal(findingGoal({ minutes: 10, findings: 5 }), 5)
})

test('rmsLevel maps samples to 0..1', () => {
  assert.equal(rmsLevel(new Float32Array(0)), 0)
  assert.equal(rmsLevel(new Float32Array(256)), 0)
  assert.equal(rmsLevel(new Float32Array(256).fill(1)), 1)
  const quiet = rmsLevel(new Float32Array(256).fill(0.03))
  assert.ok(quiet > 0 && quiet < 0.2)
  assert.equal(rmsLevel(new Float32Array(256).fill(-0.03)), quiet)
})

test('smoothLevel rises at once and falls slowly', () => {
  assert.equal(smoothLevel(0.2, 0.8), 0.8)
  const fall = smoothLevel(0.8, 0)
  assert.ok(fall > 0.5 && fall < 0.8)
})
