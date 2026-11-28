import { test, expect, openSoundCheck } from './test'

// No fake device here: the browser has no microphone to give, and the stub
// makes the refusal explicit.
test('without a microphone the fallback shows and text practice still starts', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await page.goto('/?text&lesson=gp-001-full')
  await openSoundCheck(page)
  await page.getByRole('button', { name: 'Test microphone' }).click()
  await expect(page.getByRole('status')).toHaveText(
    'No microphone. You can type instead.',
  )
  await expect(page.getByText('No microphone', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'End interview' }).click()
})
