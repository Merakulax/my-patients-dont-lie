import { mockVoicePeer } from './mock-voice-peer'
import { expect, test } from './test'
import type { Page } from '@playwright/test'
import type { Snapshot } from '../../src/shared/session'

async function ask(page: Page, question: string, answer: RegExp) {
  await page.getByLabel('Your question').fill(question)
  await page.getByLabel('Send question').click()
  await expect(
    page.getByRole('log').locator('.patient-message').last(),
  ).toContainText(answer)
}

for (const scenario of [
  {
    question: 'That sounds hard. Your work is important to you.',
    answer: /work matters/i,
    emotion: 'relieved',
  },
  {
    question: 'Are you allergic to any medicines?',
    answer: /penicillin/i,
    emotion: 'concerned',
  },
]) {
  test(
    'after voicing a work concern the patient looks ' + scenario.emotion,
    async ({ page }, testInfo) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/?text&lesson=gp-001-full')
      await page.getByRole('button', { name: 'Use text' }).click()
      await expect(page.getByRole('log')).toContainText('My wife made me come')
      const stage = page.locator('.stage')
      await expect(stage.getByRole('img')).toHaveAccessibleName(/guarded/i)
      await ask(page, 'What do you do for work?', /fit for work/i)
      await expect(stage.getByRole('img')).toHaveAccessibleName(/concerned/i)
      await ask(page, scenario.question, scenario.answer)
      await expect(stage.getByRole('img')).toHaveAccessibleName(
        new RegExp(scenario.emotion, 'i'),
      )
      await testInfo.attach(scenario.emotion, {
        body: await stage.screenshot(),
        contentType: 'image/png',
      })
    },
  )
}

test('the mouth follows remote audio, pauses inside a reply, and closes on interruption', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () =>
      new AudioContext().createMediaStreamDestination().stream
  })
  await page.addInitScript(mockVoicePeer)
  await page.route('**/connect', (route) =>
    route.fulfill({ json: { sdp: 'mock' } }),
  )
  await page.route('**/ready', (route) => route.fulfill({ json: {} }))
  await page.goto('/?lesson=gp-001-full')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(
    page.getByRole('button', { name: 'End interview' }),
  ).toBeEnabled()
  await page.evaluate(async () => {
    const w = window as unknown as {
      playPatientAudio(stream: MediaStream): void
      setPatientVolume(level: number): void
      setPatientPitch(hz: number): void
    }
    const ctx = new AudioContext()
    const tone = ctx.createOscillator()
    tone.frequency.value = 500
    const gain = ctx.createGain()
    gain.gain.value = 0
    const remote = ctx.createMediaStreamDestination()
    tone.connect(gain).connect(remote)
    tone.start()
    await ctx.resume()
    w.setPatientVolume = (level) => {
      gain.gain.value = level
    }
    w.setPatientPitch = (hz) => {
      tone.frequency.value = hz
    }
    w.playPatientAudio(remote.stream)
  })
  const emit = (type: string) =>
    page.evaluate((type) => {
      const w = window as unknown as { emitCaption: (e: object) => void }
      w.emitCaption({ type, response_id: 'reply' })
    }, type)
  const volume = (level: number) =>
    page.evaluate((level) => {
      const w = window as unknown as {
        setPatientVolume: (level: number) => void
      }
      w.setPatientVolume(level)
    }, level)
  const mouth = () =>
    page
      .locator('.stage [role=img]')
      .evaluate(
        (face) =>
          parseFloat(getComputedStyle(face).getPropertyValue('--mouth-x')) || 0,
      )
  const portrait = page.locator('.stage [role=img]')
  await expect(portrait.locator('g[filter]')).toBeVisible()
  await emit('output_audio_buffer.started')
  expect(await mouth()).toBe(0)
  await volume(0.25)
  await expect.poll(mouth).toBeLessThan(0)
  // Hold the head position, gaze and jaw at this exact instant. Compare the
  // actual rendered mouth layer against the resting photo at that same pose.
  const nose = await portrait.evaluate((element) => {
    const svg = element as SVGSVGElement
    const still = svg.cloneNode(true) as SVGSVGElement
    const bounds = svg.getBoundingClientRect()
    Object.assign(still.style, {
      position: 'fixed',
      left: bounds.left + 'px',
      top: bounds.top + 'px',
      width: bounds.width + 'px',
      height: bounds.height + 'px',
      zIndex: '9999',
    })
    still.id = 'speech-sample'
    still.querySelector('filter')!.id = 'sample-filter'
    still.querySelector('g')!.setAttribute('filter', 'url(#sample-filter)')
    document.body.appendChild(still)
    const matrix = still.getScreenCTM()!
    const a = new DOMPoint(356, 214).matrixTransform(matrix)
    const b = new DOMPoint(419, 245).matrixTransform(matrix)
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }
  })
  const sample = page.locator('#speech-sample')
  const lips = sample.locator('g > svg').first()
  const speakingLips = await lips.screenshot()
  const speakingNose = await page.screenshot({ clip: nose })
  await lips.locator('image').evaluate((image) => {
    image.style.visibility = 'hidden'
  })
  expect(await lips.screenshot()).not.toEqual(speakingLips)
  expect((await page.screenshot({ clip: nose })).equals(speakingNose)).toBe(
    true,
  )
  await sample.evaluate((still) => still.remove())
  await expect.poll(mouth).toBeLessThan(-176 * 16)
  await page.evaluate(() =>
    (
      window as unknown as { setPatientPitch(hz: number): void }
    ).setPatientPitch(5500),
  )
  await expect.poll(mouth).toBeGreaterThan(-176 * 9)
  // The review of an earlier disclosure arrives during the next spoken reply.
  const id = await page.evaluate(() =>
    sessionStorage.getItem('rounds.interview'),
  )
  const endpoint = '/api/sessions/' + id
  const snapshot: Snapshot = await (await page.request.get(endpoint)).json()
  snapshot.turns.push({
    id: 'reviewed-concern',
    input: 'typed',
    question: 'What do you do for work?',
    text: 'I need to be fit for work.',
    status: 'delivered',
    emotion: 'concerned',
    createdAt: snapshot.startedAt,
    deliveredAt: snapshot.startedAt + 1,
  })
  await page.route('**' + endpoint, (route) =>
    route.fulfill({ json: snapshot }),
  )
  const speakingFace = page.getByRole('img', {
    name: /Simulated patient looking concerned/i,
  })
  await expect(speakingFace).toBeVisible()
  await expect(speakingFace.locator('image[width="768"]')).toHaveCount(1)
  await expect.poll(mouth).toBeLessThan(0)
  await volume(0)
  await expect.poll(mouth).toBe(0)
  await volume(0.25)
  await expect.poll(mouth).toBeLessThan(0)
  await emit('output_audio_buffer.cleared')
  await expect.poll(mouth).toBe(0)
  await page.unrouteAll({ behavior: 'wait' })
})

test('the lids close completely and reopen within 170 milliseconds', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const face = page.locator('.stage [role=img]')
  await expect(face.locator('g[filter]')).toBeVisible()
  const blink = face.evaluateHandle(
    (element) =>
      new Promise<{ duration: number; closed: boolean }>((resolve) => {
        const image =
          element.querySelectorAll<SVGImageElement>('g > svg > image')[1]
        const shut =
          image.closest('svg')!.width.baseVal.value - image.width.baseVal.value
        let start = 0,
          closed = false
        function sample(now: number) {
          const offset = new DOMMatrix(getComputedStyle(image).transform).e
          if (offset !== 0 && start === 0) start = now
          if (offset === shut) closed = true
          if (offset === 0 && start) resolve({ duration: now - start, closed })
          else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
  )
  await page.clock.runFor(6500)
  const { duration, closed } = await (await blink).jsonValue()
  expect(closed).toBe(true)
  expect(duration).toBeGreaterThan(80)
  expect(duration).toBeLessThanOrEqual(170)
})

test('relaxing the face moves one photographic surface through intermediate poses', async ({
  page,
}) => {
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const face = page.getByRole('img', { name: /Simulated patient looking/ })
  const portrait = face.locator('image[width="768"]')
  await ask(page, 'What do you do for work?', /fit for work/i)
  await expect(face).toHaveAccessibleName(/concerned/i)
  await expect(face.locator('g')).toHaveAttribute('filter', /url\(#/)
  await expect(portrait).toHaveCount(1)
  const midTransition = page.waitForFunction(() => {
    const face = document.querySelector('.stage [role="img"]')
    const mix = face?.querySelector<SVGFECompositeElement>(
      'feComposite[result="upperPoseSecond"]',
    )
    const smile = face?.querySelector<SVGFECompositeElement>(
      'feComposite[result="lowerPoseSecond"]',
    )
    return (
      mix &&
      smile &&
      mix.k3.baseVal > 0.2 &&
      mix.k3.baseVal < 0.9 &&
      mix.k3.baseVal - smile.k3.baseVal > 0.08
    )
  })
  await ask(
    page,
    'That sounds hard. Your work is important to you.',
    /work matters/i,
  )
  await midTransition
  await expect(portrait).toHaveCount(1)
  await expect(portrait).toHaveAttribute('href', '/patient/neutral.webp')
  await expect
    .poll(() =>
      face
        .locator('feComposite[result="lowerPoseSecond"]')
        .evaluate((op) => (op as SVGFECompositeElement).k3.baseVal),
    )
    .toBe(1)
})
