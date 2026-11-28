import { test, expect } from '@playwright/test'

// A voice start that never finishes connecting, so the cancel button shows.
async function holdConnecting(page: import('@playwright/test').Page) {
  const snapshot = {
    id: 'cancel-test',
    mode: 'voice',
    patient: { name: null, age: null },
    startedAt: Date.now(),
    endedAt: null,
    report: null,
    voiceError: null,
    turns: [],
  }
  const ends: Array<(status: number) => void> = []
  await page.route(/\/api\/sessions(?:\/|$)/, async (route) => {
    const url = route.request().url()
    if (url.endsWith('/end')) {
      const status = await new Promise<number>((resolve) => ends.push(resolve))
      if (status === 200)
        await route.fulfill({ json: { ...snapshot, endedAt: Date.now() } })
      else await route.fulfill({ status, json: { error: 'End failed' } })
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
  await page.goto('/')
  await page.getByRole('button', { name: 'Start voice interview' }).click()
  const cancel = page.getByRole('button', { name: 'Cancel connection' })
  await cancel.click()
  await expect(page.getByText('Cancelling…')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancelling…' })).toHaveCount(0)
  await expect(cancel).toBeDisabled()
  // End is tried three times before it counts as failed.
  for (const attempt of [0, 1, 2]) {
    await expect.poll(() => ends.length).toBe(attempt + 1)
    ends[attempt](500)
  }
  await expect(page.locator('.alert')).toContainText('End failed')
  await expect(page.getByText('Could not cancel.')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Your next patient is in the room.' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'End interview' })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Cancelling…')).toBeVisible()
  await expect.poll(() => ends.length).toBe(4)
  ends[3](200)
  await expect(
    page.getByRole('button', { name: 'Start voice interview' }),
  ).toBeEnabled()
  await expect(page.locator('.alert')).toHaveCount(0)
})

test('a cancel the server refuses goes back to a fresh start screen', async ({
  page,
}) => {
  const ends = await holdConnecting(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Start voice interview' }).click()
  await page.getByRole('button', { name: 'Cancel connection' }).click()
  await expect.poll(() => ends.length).toBe(1)
  ends[0](404)
  await expect(
    page.getByRole('button', { name: 'Start voice interview' }),
  ).toBeEnabled()
  await expect(page.getByText('Could not cancel.')).toHaveCount(0)
  expect(ends.length).toBe(1)
})
