import { test, expect } from './test'

test('findings group by skill, open the critical gaps first and work by keyboard', async ({
  page,
}) => {
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  for (const q of [
    'Hello, I am Dr Lee. What brings you in today?',
    'Are you allergic to any medicines?',
    'Do you smoke?',
  ]) {
    await page.getByLabel('Your question').fill(q)
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('log')).toContainText(q)
    await page.waitForTimeout(400)
  }
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(
    page.getByRole('heading', { name: 'Findings by skill' }),
  ).toBeVisible()
  const areas = page.locator('.sm-area')
  await expect(areas).toHaveCount(6)
  await expect(areas.first().locator(':scope > summary')).toContainText(
    'Exploring the complaint',
  )
  // Only sections with critical gaps open at first, at most two.
  const open = page.locator('.sm-area[open]')
  const count = await open.count()
  expect(count).toBeGreaterThan(0)
  expect(count).toBeLessThanOrEqual(2)
  for (let i = 0; i < count; i++)
    await expect(open.nth(i).locator(':scope > summary')).toContainText(
      'critical missed',
    )
  // The hidden finding stays folded behind its question.
  const card = open.first().locator('.sm-opp').first()
  await expect(card).toContainText(/Try asking|Try this/)
  await expect(card.locator('.sm-opened p')).toBeHidden()
  await card.locator('.sm-opened summary').click()
  await expect(card.locator('.sm-opened p')).toBeVisible()
  // Internal names never show.
  await expect(page.locator('#db-areas').locator('..')).not.toContainText(
    'Red flags',
  )
  // A closed section opens with the keyboard and explains its skill.
  const trust = page.locator('.sm-area', { hasText: 'Building trust' })
  await expect(trust).not.toHaveAttribute('open')
  await trust.locator(':scope > summary').focus()
  await page.keyboard.press('Enter')
  await expect(trust).toHaveAttribute('open')
  await expect(trust).toContainText('How you opened')
  await expect(trust).toContainText('Lay language')
  await expect(page.getByText('Full transcript')).toBeVisible()
})
