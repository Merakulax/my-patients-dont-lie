import { expect, test, openSoundCheck } from './test'
import { hydrated } from './hydrated'
import { readFileSync } from 'node:fs'
import { mockVoicePeer } from './mock-voice-peer'
import { installRoomMicrophone } from './room-microphone'
import type { Snapshot } from '../../src/shared/session'

test('an inconclusive microphone check starts muted and only transmits while held', async ({
  page,
}) => {
  await page.addInitScript(mockVoicePeer)
  await page.addInitScript(installRoomMicrophone)
  await page.route('**/connect', (route) =>
    route.fulfill({ json: { sdp: 'mock' } }),
  )
  await page.route('**/ready', (route) => route.fulfill({ json: {} }))
  await page.goto('/?lesson=gp-001-full')
  await hydrated(page)
  await openSoundCheck(page)
  await page
    .getByRole('combobox', { name: 'Voice control' })
    .selectOption('crowded')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(page.getByText(/Stay quiet for two seconds/)).toBeVisible()
  await expect(page.getByText(/At your usual volume/)).toBeVisible()
  // The fixture plays exactly the same level throughout both calibration steps.
  const hold = page.getByRole('button', { name: 'Hold to speak' })
  await expect(hold).toBeVisible({ timeout: 12000 })
  const enabled = () => page.evaluate(() => window.outgoingMicrophone.enabled)
  expect(await enabled()).toBe(false)
  expect(
    await page.evaluate(() => window.roomMic.requestedAudio),
  ).toMatchObject({
    autoGainControl: false,
    echoCancellation: true,
    noiseSuppression: true,
  })
  await hold.focus()
  await page.keyboard.down('Space')
  await expect.poll(enabled).toBe(true)
  const speech = (type: string) =>
    page.evaluate(
      (type) =>
        (window as unknown as { emitCaption(e: object): void }).emitCaption({
          type,
          item_id: 'hold-test',
        }),
      type,
    )
  await speech('input_audio_buffer.speech_started')
  await page.keyboard.up('Space')
  await expect.poll(enabled).toBe(false)
  const commits = () =>
    page.evaluate(
      () =>
        (
          window as unknown as { sentEventTypes: string[] }
        ).sentEventTypes.filter((type) => type === 'input_audio_buffer.commit')
          .length,
    )
  await expect.poll(commits).toBe(1)
  await hold.hover()
  await page.mouse.down()
  await expect.poll(enabled).toBe(true)
  await speech('input_audio_buffer.speech_started')
  await speech('input_audio_buffer.speech_stopped')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(enabled).toBe(false)
  await page.mouse.up()
  await expect(hold).toHaveAttribute('aria-pressed', 'false')
  await hold.focus()
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  // A delayed VAD start may arrive after the release grace period.
  await new Promise((resolve) => setTimeout(resolve, 650))
  await page.evaluate(() =>
    (window as unknown as { emitCaption(e: object): void }).emitCaption({
      type: 'input_audio_buffer.speech_started',
      item_id: 'delayed-hold',
    }),
  )
  await expect.poll(commits).toBe(2)
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect
    .poll(() => page.evaluate(() => window.roomMic.track.readyState))
    .toBe('ended')
  expect(await commits()).toBe(2)
})

test('a stalled crowded room filter falls back to a closed microphone', async ({
  page,
}) => {
  await page.addInitScript(mockVoicePeer)
  await page.addInitScript(installRoomMicrophone)
  await page.addInitScript(() => {
    const addModule = Worklet.prototype.addModule
    Worklet.prototype.addModule = function (url, options) {
      if (String(url).endsWith('/audio/crowded-room.js'))
        return new Promise<void>(() => {})
      return addModule.call(this, url, options)
    }
  })
  await page.route('**/connect', (route) =>
    route.fulfill({ json: { sdp: 'mock' } }),
  )
  await page.route('**/ready', (route) => route.fulfill({ json: {} }))
  await page.goto('/?mic=crowded&lesson=gp-001-full')
  await hydrated(page)
  await openSoundCheck(page)
  await page
    .getByRole('combobox', { name: 'Voice control' })
    .selectOption('crowded')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(page.getByRole('button', { name: 'Hold to speak' })).toBeVisible(
    { timeout: 8000 },
  )
  expect(await page.evaluate(() => window.outgoingMicrophone.enabled)).toBe(
    false,
  )
  await page.getByRole('button', { name: 'End interview' }).click()
})

for (const mode of ['hold', 'crowded'] as const) {
  test(`live crowd speech allows a single intentional interruption in ${mode} mode`, async ({
    page,
    context,
  }) => {
    test.skip(
      !process.env.ROUNDS_BACKGROUND_WAV || !process.env.ROUNDS_TEST_WAV,
      'Supply a recording of background voices and an English allergy question for a paid Realtime check.',
    )
    test.setTimeout(100000)
    const encoded = (path: string) => readFileSync(path).toString('base64')
    await page.addInitScript(
      ({ room, voice }) => {
        navigator.mediaDevices.getUserMedia = async () => {
          const ctx = new AudioContext()
          await ctx.resume()
          const bus = ctx.createMediaStreamDestination()
          const decode = (s: string) =>
            ctx.decodeAudioData(
              Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer,
            )
          const [background, question] = await Promise.all([
            decode(room),
            decode(voice),
          ])
          function play(clip: AudioBuffer, db: number, loop = false) {
            const samples = clip.getChannelData(0)
            const rms = Math.sqrt(
              samples.reduce((sum, v) => sum + v * v, 0) / samples.length,
            )
            const src = ctx.createBufferSource()
            const gain = ctx.createGain()
            gain.gain.value = 10 ** (db / 20) / rms
            src.buffer = clip
            src.loop = loop
            src.connect(gain).connect(bus)
            const ended = new Promise<void>((resolve) => {
              src.onended = () => resolve()
            })
            src.start()
            return ended
          }
          play(background, -33, true)
          Object.assign(window, { askOverCrowd: () => play(question, -21) })
          return bus.stream
        }
      },
      {
        room: encoded(process.env.ROUNDS_BACKGROUND_WAV!),
        voice: encoded(process.env.ROUNDS_TEST_WAV!),
      },
    )
    const speak = () =>
      page.evaluate(() =>
        (window as unknown as { askOverCrowd(): Promise<void> }).askOverCrowd(),
      )
    await page.goto('/?lesson=gp-001-full')
    await hydrated(page)
    if (mode === 'crowded') {
      await openSoundCheck(page)
      await page
        .getByRole('combobox', { name: 'Voice control' })
        .selectOption('crowded')
    }
    await page.getByRole('button', { name: 'Start interview' }).click()
    try {
      if (mode === 'crowded') {
        await expect(page.getByText(/At your usual volume/)).toBeVisible({
          timeout: 10000,
        })
        await speak()
      }
      await expect(
        page.getByRole('button', {
          name: mode === 'hold' ? 'Hold to speak' : 'Mute',
          exact: true,
        }),
      ).toBeVisible({ timeout: 30000 })
      const id = await page.evaluate(() =>
        sessionStorage.getItem('rounds.interview'),
      )
      const snapshot = async (): Promise<Snapshot> =>
        (await context.request.get('/api/sessions/' + id)).json()
      await expect
        .poll(async () => (await snapshot()).turns[0]?.status, {
          timeout: 25000,
        })
        .toBe('delivered')
      expect(
        (await snapshot()).turns.filter((t) => t.input === 'voice'),
      ).toHaveLength(0)
      await page.getByLabel('Your question').fill('What do you do for work?')
      await page.getByLabel('Send question').click()
      await expect(
        page.getByText('Patient speaking', { exact: true }),
      ).toBeVisible({ timeout: 20000 })
      if (mode === 'hold') {
        await page.getByRole('heading', { name: 'Voice interview' }).click()
        await page.keyboard.down('Space')
      }
      await speak()
      if (mode === 'hold') await page.keyboard.up('Space')
      await expect
        .poll(
          async () =>
            (await snapshot()).turns.find((t) => t.input === 'voice')
              ?.inputTranscript?.text,
          { timeout: 25000 },
        )
        .toMatch(/allerg.*(medicin|medicat|drug)/i)
      const turns = (await snapshot()).turns
      expect(turns.find((t) => t.input === 'typed')?.status).toBe('interrupted')
      const caption = turns.find((t) => t.input === 'voice')!.inputTranscript!
        .text!
      expect(caption).not.toMatch(/blue|cable|demo|minutes/i)
      // Realtime can log a trailing empty VAD item. It must produce neither words nor a reply.
      const voiceTurns = async () =>
        (await snapshot()).turns.filter((t) => t.input === 'voice')
      await expect
        .poll(
          async () =>
            (await voiceTurns())
              .filter((t) => t.status !== 'no_speech')
              .map((t) => t.status),
          { timeout: 25000 },
        )
        .toEqual(['delivered'])
      for (const turn of (await voiceTurns()).filter(
        (t) => t.status === 'no_speech',
      )) {
        expect(turn.inputTranscript?.text?.trim()).toBeFalsy()
        expect(turn.text).toBe('')
        expect(turn.deliveredAt).toBeNull()
      }
      if (mode === 'crowded')
        await page
          .getByRole('button', { name: 'Switch to hold to speak' })
          .click()
      const hold = page.getByRole('button', {
        name: 'Hold to speak',
        exact: true,
      })
      await expect(hold).toHaveAttribute('aria-pressed', 'false')
      await hold.focus()
      await page.keyboard.down('Space')
      await expect(hold).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.up('Space')
      await expect(hold).toHaveAttribute('aria-pressed', 'false')
    } finally {
      const end = page.getByRole('button', { name: 'End interview' })
      if (await end.isVisible()) {
        await end.click()
        await page
          .getByRole('link', { name: 'Export session' })
          .waitFor({ timeout: 35000 })
      }
    }
  })
}
