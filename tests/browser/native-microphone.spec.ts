import { expect, test } from '@playwright/test'
import { openSoundCheck } from './test'
import { resolve } from 'node:path'

const replay = process.env.ROUNDS_NATIVE_REPLAY_WAV
test.use({
  launchOptions: {
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      ...(replay
        ? ['--use-file-for-fake-audio-capture=' + resolve(replay) + '%noloop']
        : []),
    ],
  },
})

declare global {
  interface Window {
    nativeMicReplay: {
      captureAt: number
      playback: number[]
      interruptions: number[]
      speech: number[]
      captions: string[]
    }
  }
}

test('Chrome capture rejects the bystander and transcribes the complete foreground question', async ({
  page,
}) => {
  test.skip(
    !replay,
    'Supply the timed laptop microphone replay for a live Realtime check.',
  )
  await page.addInitScript(() => {
    const log: Window['nativeMicReplay'] = {
      captureAt: 0,
      playback: [],
      interruptions: [],
      speech: [],
      captions: [],
    }
    window.nativeMicReplay = log
    const getMic = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    )
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await getMic(constraints)
      log.captureAt = performance.now()
      return stream
    }
    const create = RTCPeerConnection.prototype.createDataChannel
    RTCPeerConnection.prototype.createDataChannel = function (...args) {
      const channel = create.apply(this, args)
      channel.addEventListener('message', ({ data }) => {
        const event = JSON.parse(data)
        const ms = performance.now() - log.captureAt
        if (event.type === 'output_audio_buffer.started') log.playback.push(ms)
        if (event.type === 'output_audio_buffer.cleared')
          log.interruptions.push(ms)
        if (event.type === 'input_audio_buffer.speech_started')
          log.speech.push(ms)
        if (
          event.type === 'conversation.item.input_audio_transcription.completed'
        )
          log.captions.push(event.transcript)
      })
      return channel
    }
  })
  await page.goto('/?mic=crowded&lesson=gp-001-full')
  await openSoundCheck(page)
  await page
    .getByRole('combobox', { name: 'Voice control' })
    .selectOption('crowded')
  await page.getByRole('button', { name: 'Start interview' }).click()
  try {
    await page.waitForFunction(
      () =>
        window.nativeMicReplay.captions.length > 0 &&
        performance.now() - window.nativeMicReplay.captureAt > 21000,
      undefined,
      { timeout: 40000 },
    )
    const log = await page.evaluate(() => window.nativeMicReplay)
    expect(log.playback[0]).toBeLessThan(12000)
    expect(log.speech).toHaveLength(1)
    // Chrome starts the file as getUserMedia resolves, within a few capture frames.
    expect(log.speech[0]).toBeGreaterThan(11900)
    expect(log.speech[0]).toBeLessThan(13500)
    expect(log.interruptions).toHaveLength(1)
    expect(log.interruptions[0]).toBeGreaterThan(11900)
    const words = (s: string) => s.toLowerCase().match(/[a-z0-9']+/g)
    expect(words(log.captions.join(' '))).toEqual(
      words(
        process.env.ROUNDS_EXPECTED_QUESTION ??
          'Hello Mr Kappel are you allergic to any medicines',
      ),
    )
  } finally {
    const end = page.getByRole('button', { name: 'End interview' })
    if (await end.isVisible()) {
      await end.click()
      await page
        .getByRole('button', { name: 'Skip to score' })
        .click({ timeout: 35000 })
      await page
        .getByRole('button', { name: 'Skip', exact: true })
        .click({ timeout: 35000 })
      await page
        .getByRole('link', { name: 'Export session' })
        .waitFor({ timeout: 35000 })
    }
  }
})
