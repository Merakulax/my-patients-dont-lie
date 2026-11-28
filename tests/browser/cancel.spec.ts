import { test, expect } from '@playwright/test'

// A voice start that never finishes connecting, so the cancel button shows.
async function holdConnecting(page: import('@playwright/test').Page) {
  const snapshot = {
    id: 'cancel-test',
    mode: 'voice',
    transcriptSpeakerName: 'Rudi Kappel',
    patient: { name: null, age: null },
    startedAt: Date.now(),
    endedAt: null,
    report: null,
    voiceError: null,
    turns: [],
  }
  const ends: Array<(ok: boolean) => void> = []
  await page.route(/\/api\/sessions(?:\/|$)/, async (route) => {
    const url = route.request().url()
    if (url.endsWith('/end')) {
      const ok = await new Promise<boolean>((resolve) => ends.push(resolve))
      if (ok)
        await route.fulfill({ json: { ...snapshot, endedAt: Date.now() } })
      else await route.fulfill({ status: 500, json: { error: 'End failed' } })
      return
    }
    if (url.endsWith('/connect')) return // held: stays connecting
    return route.fulfill({ json: snapshot })
  })
  await page.addInitScript(() => {
    class Peer {
      createDataChannel() {
        return { onopen: () => {}, onmessage: () => {}, close() {} }
      }
      async createOffer() {
        return { type: 'offer', sdp: 'mock' }
      }
      addTrack() {}
      async setLocalDescription() {}
      async setRemoteDescription() {}
      close() {}
    }
    Object.assign(window, { RTCPeerConnection: Peer })
    navigator.mediaDevices.getUserMedia = async () =>
      new AudioContext().createMediaStreamDestination().stream
  })
  return ends
}

test('a failed cancel keeps the start screen, shows the error and can be retried', async ({
  page,
}) => {
  const ends = await holdConnecting(page)
  await page.goto('/?lesson=gp-001-full')
  await page.getByRole('button', { name: 'Start interview' }).click()
  const cancel = page.getByRole('button', { name: 'Cancel connection' })
  await cancel.click()
  await expect(page.getByText('Cancelling…')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancelling…' })).toHaveCount(0)
  await expect(cancel).toBeDisabled()
  await expect.poll(() => ends.length).toBe(1)
  ends[0](false)
  await expect(page.locator('.alert')).toContainText('End failed')
  await expect(page.getByText('Could not cancel.')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Your next patient is picked for you.' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'End interview' })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Cancelling…')).toBeVisible()
  await expect.poll(() => ends.length).toBe(2)
  ends[1](true)
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeEnabled()
  await expect(page.locator('.alert')).toHaveCount(0)
})
