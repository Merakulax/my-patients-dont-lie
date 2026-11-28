import { test, expect, openSoundCheck } from './test'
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
      name: 'Ready for your next patient?',
    }),
  ).toBeVisible()
  await expect(page.getByText('Not measured yet')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeInViewport()
  await expect(
    page.getByText('A first visit to see where you stand.'),
  ).toBeVisible()
  await expect(page.getByRole('radio', { name: /Recommended/ })).toBeChecked()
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
    page.getByRole('radio', { name: /Recommended/ }),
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

test('skills explain themselves and the selected patient tints its skills', async ({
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
  await expect(page.getByRole('radio', { name: /Recommended/ })).toBeChecked()
  await expect(page.getByText('Room 3', { exact: true })).toBeVisible()
  await expect(skills.locator('.is-focus')).toHaveCount(2)
  await expect(skills.locator('.is-focus').first()).toContainText(
    'Warning signs',
  )
  const row = skills.getByRole('button', { name: /^Warning signs/ })
  await row.focus()
  await expect(page.getByRole('tooltip')).toHaveText(
    'Whether you asked about the signs that would make this urgent.',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: /Reset my progress/ }),
  ).toHaveCount(0)
  await page.getByRole('radio', { name: /Room 2/ }).check()
  await expect(skills.locator('.is-focus').first()).toContainText(
    'Exploring the complaint',
  )
})

test('the sound check hears the microphone and stops again', async ({
  page,
}) => {
  await page.goto('/')
  const meter = page.getByRole('meter', { name: 'Microphone level' })
  await openSoundCheck(page)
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

test('the sound check is one collapsed row that names the voice control', async ({
  page,
}) => {
  await page.goto('/')
  await hydrated(page)
  const toggle = page.getByRole('button', { name: /^Sound check/ })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toContainText('Hold Space to speak')
  await expect(
    page.getByRole('button', { name: 'Test microphone' }),
  ).toBeHidden()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page
    .getByRole('combobox', { name: 'Voice control' })
    .selectOption('hands-free')
  await expect(toggle).toContainText('Hands-free')
  // Closing the row stops a running microphone test.
  await page.getByRole('button', { name: 'Test microphone' }).click()
  await expect(page.getByText('Hearing you', { exact: true })).toBeVisible()
  await toggle.click()
  await toggle.click()
  await expect(page.getByText('Not checked yet')).toBeVisible()
})

test('on a phone Start stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await hydrated(page)
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeInViewport()
})

test('a blocked microphone opens the sound check instead of starting', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const query = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = (async (d: PermissionDescriptor) =>
      d.name === ('microphone' as PermissionName)
        ? { state: 'denied' }
        : query(d)) as typeof navigator.permissions.query
  })
  let created = 0
  await page.route('**/api/sessions', (route) => {
    created++
    return route.continue()
  })
  await page.goto('/')
  await hydrated(page)
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Your browser is blocking the microphone' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /^Sound check/ }),
  ).toHaveAttribute('aria-expanded', 'true')
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeEnabled()
  expect(created).toBe(0)
})
