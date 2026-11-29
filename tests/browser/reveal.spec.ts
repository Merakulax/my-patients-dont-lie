import { test, expect, type Page } from './test'

test.use({ passReveal: false })

async function playShortSession(page: Page) {
  await page.goto('/?text&lesson=gp-001-full')
  await page.evaluate(() => {
    localStorage.removeItem('rounds.student.v1')
    localStorage.removeItem('rounds.student.seen.v1')
  })
  await page.reload()
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  for (const q of [
    'Hello, I am Dr Lee. What brings you in today?',
    'Are you allergic to any medicines?',
    'Do you smoke?',
    'Can you tell me more about the chest pain?',
  ]) {
    await page.getByLabel('Your question').fill(q)
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('log')).toContainText(q)
    await page.waitForTimeout(400)
  }
  await page.getByRole('button', { name: 'End interview' }).click()
}

test('the reveal walks rings, skills and takeaways, then the debrief, once', async ({
  page,
}) => {
  await playShortSession(page)
  const rings = page.getByRole('heading', { name: 'Interview complete' })
  await expect(rings).toBeVisible()
  await expect(rings).toBeFocused()
  await expect(
    page.getByRole('img', { name: /^Overall \d+ percent/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  const skills = page.getByRole('heading', { name: 'Your skills' })
  await expect(skills).toBeFocused()
  // The verdict waits for the bars to land.
  await expect(
    page.getByText(
      /skills? grew$|skills? dipped this time$|Your skills held steady/,
    ),
  ).toBeVisible()
  await expect(page.getByText('Warning signs')).toBeVisible()
  await page.getByRole('button', { name: 'See key takeaways' }).click()
  await expect(page.locator('.rv-card').first()).toBeVisible()
  await expect(page.getByText('Try asking').first()).toBeVisible()
  // The missed finding stays folded until asked for.
  const fold = page.locator('.rv-missed').first()
  await expect(fold.locator('p')).toBeHidden()
  await fold.locator('summary').click()
  await expect(fold.locator('p')).toBeVisible()
  await page.getByRole('button', { name: 'Full debrief' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByText('Your skills after this session').click()
  await expect(page.getByText('Tick marks your previous level')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(rings).toHaveCount(0)
  await page.getByRole('button', { name: 'Start next case' }).first().click()
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeVisible()
})

test('skip works in the middle of the ring animation', async ({ page }) => {
  await playShortSession(page)
  await expect(
    page.getByRole('heading', { name: 'Interview complete' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
})

test('reduced motion shows each step at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await playShortSession(page)
  await expect(page.getByText('OVERALL')).toBeVisible()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(
    page.getByText(
      /skills? grew$|skills? dipped this time$|Your skills held steady/,
    ),
  ).toBeVisible({ timeout: 500 })
})
