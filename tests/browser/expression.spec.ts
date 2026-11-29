import { mockVoicePeer } from './mock-voice-peer'
import { expect, test } from './test'
import type { Page } from '@playwright/test'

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
      await expect(stage.getByRole('img')).toHaveAccessibleName(/attentive/i)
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
  const lips = page.locator('.stage g[opacity="1"] svg').first()
  const resting = await lips.screenshot()
  await emit('output_audio_buffer.started')
  expect(await mouth()).toBe(0)
  await volume(0.25)
  await expect.poll(mouth).toBeLessThan(0)
  expect(await lips.screenshot()).not.toEqual(resting)
  await volume(0)
  await expect.poll(mouth).toBe(0)
  await volume(0.25)
  await expect.poll(mouth).toBeLessThan(0)
  await emit('output_audio_buffer.cleared')
  await expect.poll(mouth).toBe(0)
})
