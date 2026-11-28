import { expect, test, openSoundCheck } from './test'
import { hydrated } from './hydrated'
import { mockVoicePeer } from './mock-voice-peer'
import { installRoomMicrophone } from './room-microphone'

for (const filterAvailable of [true, false]) {
  test(
    filterAvailable
      ? 'room noise is reduced on the outgoing microphone'
      : 'a blocked filter falls back to the live microphone',
    async ({ page }) => {
      await page.addInitScript(mockVoicePeer)
      await page.addInitScript(installRoomMicrophone)
      await page.route('**/connect', (route) =>
        route.fulfill({ json: { sdp: 'mock' } }),
      )
      await page.route('**/ready', (route) => route.fulfill({ json: {} }))
      if (!filterAvailable)
        await page.addInitScript(() => {
          const addModule = Worklet.prototype.addModule
          Worklet.prototype.addModule = function (url, options) {
            if (String(url).endsWith('/rnnoise/worklet.js'))
              return Promise.reject(
                new DOMException('Blocked', 'SecurityError'),
              )
            return addModule.call(this, url, options)
          }
        })
      await page.goto('/?lesson=gp-001-full')
      await hydrated(page)
      await openSoundCheck(page)
      await page
        .getByRole('combobox', { name: 'Voice control' })
        .selectOption('hands-free')
      await page.getByRole('button', { name: 'Start interview' }).click()
      const mute = page.getByRole('button', { name: 'Mute', exact: true })
      await expect(mute).toBeEnabled()
      expect(
        await page.evaluate(() => window.roomMic.requestedAudio),
      ).toMatchObject({
        echoCancellation: true,
        autoGainControl: true,
        noiseSuppression: !filterAvailable,
      })
      const levels = await page.evaluate(async () => {
        const { context, track } = window.roomMic
        function meter(track: MediaStreamTrack) {
          const analyser = context.createAnalyser()
          context
            .createMediaStreamSource(new MediaStream([track]))
            .connect(analyser)
          const frame = new Float32Array(analyser.fftSize)
          return () => {
            analyser.getFloatTimeDomainData(frame)
            return frame.reduce((sum, x) => sum + x * x, 0) / frame.length
          }
        }
        const dry = meter(track)
        const wet = meter(window.outgoingMicrophone)
        let raw = 0
        let outgoing = 0
        // Allow one second to settle, then sample across two keyboard taps.
        await new Promise((r) => setTimeout(r, 1000))
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 50))
          raw += dry()
          outgoing += wet()
        }
        return {
          inputRms: Math.sqrt(raw / 20),
          reductionDb: 10 * Math.log10(raw / outgoing),
        }
      })
      expect(levels.inputRms).toBeGreaterThan(0.015)
      await test.info().attach('microphone-levels', {
        body: JSON.stringify(levels),
        contentType: 'application/json',
      })
      if (filterAvailable) expect(levels.reductionDb).toBeGreaterThan(12)
      else expect(Math.abs(levels.reductionDb)).toBeLessThan(1)
      const enabled = () =>
        page.evaluate(() => [
          window.roomMic.track.enabled,
          window.outgoingMicrophone.enabled,
        ])
      await mute.click()
      await expect.poll(enabled).toEqual([false, false])
      await page.getByRole('button', { name: 'Unmute' }).click()
      await expect.poll(enabled).toEqual([true, true])
      await page.getByRole('button', { name: 'End interview' }).click()
      await expect
        .poll(() =>
          page.evaluate(() => [
            window.roomMic.track.readyState,
            window.outgoingMicrophone.readyState,
          ]),
        )
        .toEqual(['ended', 'ended'])
    },
  )
}
