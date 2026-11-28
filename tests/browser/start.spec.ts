import { test, expect } from '@playwright/test'

// The fake device and the auto-accepted prompt only apply to this file. The
// config's own launch options (such as a local executablePath) are kept.
test.use({
  launchOptions: async ({ launchOptions }, use) =>
    use({
      ...launchOptions,
      args: [
        ...(launchOptions.args ?? []),
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    }),
})

test('the start screen fits the viewport and names no patient', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Your next patient is in the room.',
    }),
  ).toBeVisible()
  await expect(
    page.getByText('8 minutes · 28 findings to uncover'),
  ).toBeVisible()
  await expect(
    page.getByRole('radio', { name: /Matter of fact/ }),
  ).toBeChecked()
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(/Thomas|Berger|angina|chest/i)
  const fits = await page.evaluate(
    () => document.documentElement.scrollHeight <= window.innerHeight,
  )
  expect(fits).toBe(true)
})

test('the sound check hears the microphone and stops again', async ({
  page,
}) => {
  await page.goto('/')
  const meter = page.getByRole('meter', { name: 'Microphone level' })
  await expect(page.getByText('Not checked yet')).toBeVisible()
  await page.getByRole('button', { name: 'Test microphone' }).click()
  await expect(page.getByText('Hearing you', { exact: true })).toBeVisible()
  await expect
    .poll(async () => Number(await meter.getAttribute('aria-valuenow')))
    .toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Test microphone' }).click()
  await expect(page.getByText('Not checked yet')).toBeVisible()
  await expect(meter).toHaveAttribute('aria-valuenow', '0')
  await page.getByRole('button', { name: 'Play test sound' }).click()
})
