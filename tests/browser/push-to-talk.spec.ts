import { expect, test } from './test'
import { mockVoicePeer } from './mock-voice-peer'
import { installRoomMicrophone } from './room-microphone'

test('new voice interviews transmit only while Space or the talk button is held', async ({
  page,
}) => {
  await page.addInitScript(mockVoicePeer)
  await page.addInitScript(installRoomMicrophone)
  await page.route('**/connect', (route) =>
    route.fulfill({ json: { sdp: 'mock' } }),
  )
  await page.route('**/ready', (route) => route.fulfill({ json: {} }))
  await page.goto('/?lesson=gp-001-full')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(
    page.getByRole('button', { name: 'End interview' }),
  ).toBeVisible()
  const tracks = () =>
    page.evaluate(() => [
      window.roomMic.track.enabled,
      window.outgoingMicrophone.enabled,
    ])
  await expect.poll(tracks).toEqual([false, false])
  const hold = page.getByRole('button', { name: 'Hold to speak' })
  await expect(hold).toBeVisible()
  await expect(hold).not.toBeFocused()
  await page.keyboard.down('Space')
  await expect.poll(tracks).toEqual([true, true])
  await page.keyboard.down('Space')
  await expect(hold).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.up('Space')
  await expect.poll(tracks).toEqual([false, false])

  const question = page.getByRole('textbox', { name: 'Your question' })
  await question.fill('How')
  await page.keyboard.down('Space')
  await expect.poll(tracks).toEqual([false, false])
  await page.keyboard.up('Space')
  await expect(question).toHaveValue('How ')
  const guide = page.getByRole('button', { name: 'Session guide' })
  await guide.focus()
  await page.keyboard.down('Space')
  await expect.poll(tracks).toEqual([false, false])
  await page.keyboard.up('Space')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close guide' }).click()
  await question.focus()
  await question.blur()
  await page.keyboard.down('Space')
  await expect.poll(tracks).toEqual([true, true])
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect.poll(tracks).toEqual([false, false])
  await page.keyboard.up('Space')
  await hold.focus()
  await page.keyboard.down('Enter')
  await expect.poll(tracks).toEqual([true, true])
  await page.keyboard.up('Enter')
  await expect.poll(tracks).toEqual([false, false])
  await page.getByRole('button', { name: 'Switch to hands-free' }).click()
  await expect.poll(tracks).toEqual([true, true])
  await expect(
    page.getByRole('button', { name: 'Hold to speak', exact: true }),
  ).toBeHidden()
  await page.getByRole('button', { name: 'Switch to hold to speak' }).click()
  await expect.poll(tracks).toEqual([false, false])
  await expect(hold).toBeVisible()
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect
    .poll(() => page.evaluate(() => window.roomMic.track.readyState))
    .toBe('ended')
  await page.getByRole('button', { name: 'Start next case' }).first().click()
  await expect(
    page.getByRole('button', { name: /^Sound check/ }),
  ).toContainText('Hold Space to speak')
})
