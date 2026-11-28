import { test, expect, type Page } from './test'

test.use({ passReveal: false })

async function playShortSession(page: Page) {
  await page.goto('/?text')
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

test('the reveal walks rings, then skills, then the debrief, once', async ({
  page,
}) => {
  await playShortSession(page)
  const rings = page.getByRole('heading', { name: 'Here is how it went.' })
  await expect(rings).toBeVisible()
  await expect(rings).toBeFocused()
  await expect(
    page.getByRole('img', { name: /^Overall \d+ percent/ }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Next: your skills' }).click()
  const skills = page.getByRole('heading', {
    name: /skills? went up\.$|Your skills held steady\./,
  })
  await expect(skills).toBeVisible()
  await expect(skills).toBeFocused()
  await expect(page.getByText('Warning signs')).toBeVisible()
  await page.getByRole('button', { name: 'See the full debrief' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Your skills after this session' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Meet your next patient' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(rings).toHaveCount(0)
  await page.getByRole('button', { name: 'Meet your next patient' }).click()
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeVisible()
})

test('skip works in the middle of the ring animation', async ({ page }) => {
  await playShortSession(page)
  await expect(
    page.getByRole('heading', { name: 'Here is how it went.' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Skip to the debrief' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
})
