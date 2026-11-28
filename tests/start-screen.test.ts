import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  CASES,
  LESSONS,
  lessonChoices,
  lessonLine,
} from '../src/components/start/cases'
import { StartScreen } from '../src/components/start/start-screen'
import { rmsLevel, smoothLevel } from '../src/components/start/use-mic-level'

const choices = CASES.map((choice) => ({
  ...choice,
  length: { minutes: 5, findings: 14 },
  ...(choice.caseId === 'gp-001' && { quick: { minutes: 3, findings: 8 } }),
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

test('a new student is offered the first easy lesson and told why', () => {
  const html = render()
  assert.match(html, /Session 1 · General practice/)
  assert.match(html, /Your next patient is picked for you\./)
  assert.match(
    html,
    /Start with a short one\. You know nothing about them yet\./,
  )
  assert.match(html, /Recommended for you/)
  assert.match(html, /A first visit to see where you stand\./)
  assert.match(html, /Room 2<\/strong>/)
  assert.match(html, /Easy · 5 minutes · 14 findings/)
  // One radio per lesson, the recommended one checked.
  assert.equal(html.match(/name="lesson"/g)?.length, LESSONS.length)
  assert.equal(html.match(/name="lesson"[^>]*checked/g)?.length, 1)
  assert.match(html, /Or choose another/)
  assert.match(html, /Room 1 · short visit/)
  assert.match(html, /Medium · 3 minutes/)
  // Easy target challenge: tips before by default.
  assert.match(html, /name="tips" checked/)
})

test('the skills panel shows six named skills, no internal ids', () => {
  const html = render()
  assert.match(html, /Your skills/)
  assert.match(html, /No sessions yet/)
  for (const name of [
    'Exploring the complaint',
    'Warning signs',
    'Background and risks',
    'Building trust',
    'Structure and focus',
  ])
    assert.match(html, new RegExp(`${name}<`))
  assert.match(html, /aria-label="About Warning signs"/)
  assert.doesNotMatch(html, /red_flags|rapport|chief_complaint|>perspective</)
  assert.equal(html.match(/class="sm-focus"/g)?.length, 2)
  assert.match(html, /Reset my progress/)
})

test('a preselected lesson is checked instead of the recommendation', () => {
  const html = render(choices, 'gp-001-full')
  const checked = html
    .match(/<label[^]*?<\/label>/g)!
    .filter((l) => /name="lesson"[^>]*checked/.test(l))
  assert.equal(checked.length, 1)
  assert.match(checked[0], /Room 1<\/strong>/)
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
      length: { minutes: 4, findings: 9 },
    },
  ])
  assert.equal(only.length, 1)
  assert.equal(only[0].caseId, 'other')
  assert.equal(lessonLine(only[0], true), 'Medium · 4 minutes · 9 findings')
  assert.equal(lessonLine({ ...only[0], minutes: 1 }), 'Medium · 1 minute')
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
