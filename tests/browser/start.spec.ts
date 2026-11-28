import { test, expect } from '@playwright/test'
import { hydrated } from './hydrated'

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

test('a new student is offered a lesson and the page names no patient', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Your next patient is picked for you.',
    }),
  ).toBeVisible()
  await expect(page.getByText('Session 1 · General practice')).toBeVisible()
  await expect(
    page.getByText('A first visit to see where you stand.'),
  ).toBeVisible()
  await expect(
    page.getByRole('radio', { name: /Recommended for you/ }),
  ).toBeChecked()
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(
    /Rudi|Kappel|Berger|angina|chest|Matter of fact|Starts with a story|red_flags|rapport/i,
  )
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    )
    expect(overflow).toBe(false)
  }
})

test('another lesson can be chosen and starts at its length', async ({
  page,
}) => {
  await page.goto('/?text')
  await hydrated(page)
  const short = page.getByRole('radio', { name: /Room 1 · short visit/ })
  await short.check()
  await expect(short).toBeChecked()
  await expect(
    page.getByRole('radio', { name: /Recommended for you/ }),
  ).not.toBeChecked()
  const created = page.waitForRequest(
    (r) => r.url().endsWith('/api/sessions') && r.method() === 'POST',
  )
  await page.getByRole('button', { name: 'Use text' }).click()
  expect((await created).postDataJSON()).toMatchObject({
    caseId: 'gp-001',
    length: 'quick',
  })
  await expect(
    page.getByRole('button', { name: 'End interview' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'End interview' }).click()
})

test('skill names explain themselves and progress resets after one question', async ({
  page,
}) => {
  await page.goto('/?debug=1')
  await hydrated(page)
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await page
    .getByRole('button', { name: 'Good listener, misses warning signs' })
    .click()
  await page.keyboard.press('Escape')
  const skills = page.getByRole('region', { name: 'Your skills' })
  await expect(
    skills.getByRole('meter', { name: 'Warning signs' }),
  ).toHaveAttribute('aria-valuenow', '22')
  await expect(
    page.getByRole('radio', { name: /Room 3/ }).first(),
  ).toBeChecked()
  const info = skills.getByRole('button', { name: 'About Warning signs' })
  await info.focus()
  await expect(page.getByRole('tooltip')).toHaveText(
    'Whether you asked about the signs that would make this urgent.',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await skills.getByRole('button', { name: 'Reset my progress' }).click()
  await expect(
    skills.getByText('Reset all six skills to the start?'),
  ).toBeVisible()
  await skills.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(
    skills.getByRole('meter', { name: 'Warning signs' }),
  ).toHaveAttribute('aria-valuenow', '30')
  await expect(skills.getByText('No sessions yet')).toBeVisible()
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
