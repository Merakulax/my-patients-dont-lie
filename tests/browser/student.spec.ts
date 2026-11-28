import { test, expect, type Page } from '@playwright/test'

const levels = async (page: Page) => {
  const drawer = page.getByRole('complementary', { name: 'Debug drawer' })
  return (await drawer.getByRole('region', { name: 'Student' }).innerText())
    .replace(/\s+/g, '')
    .trim()
}

test('levels are saved once per session and survive a reload', async ({
  page,
}) => {
  await page.goto('/?debug=1&text&lesson=gp-001-full')
  await page.evaluate(() => {
    localStorage.removeItem('rounds.student.v1')
    localStorage.removeItem('rounds.student.seen.v1')
  })
  await page.reload()
  await page.getByRole('button', { name: 'Use text' }).click()
  const feed = page.getByRole('log')
  await expect(feed).toContainText('My wife made me come')
  for (const q of [
    'Are you allergic to any medicines?',
    'Do you smoke?',
    'Can you tell me more about the chest pain?',
  ]) {
    await page.getByLabel('Your question').fill(q)
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('log')).toContainText(q)
    await page.waitForTimeout(500)
  }
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Student' })).toContainText(
    /Sessions\s*1/,
  )
  const first = await levels(page)
  expect(first).not.toContain('Exploringthecomplaint30Warningsigns30')
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Student' })).toContainText(
    /Sessions\s*1/,
  )
  expect(await levels(page)).toBe(first)
  await page
    .getByRole('complementary', { name: 'Debug drawer' })
    .getByRole('button', { name: 'Reset', exact: true })
    .click()
  await expect(page.getByRole('region', { name: 'Student' })).toContainText(
    /Sessions\s*0/,
  )
  // The finished session is still on screen; a reload must not apply it again.
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Student' })).toContainText(
    /Sessions\s*0/,
  )
})

test('a demo profile can be loaded in the drawer', async ({ page }) => {
  await page.goto('/?debug=1&text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await page
    .getByRole('button', { name: 'Good listener, misses warning signs' })
    .click()
  await expect(page.getByRole('region', { name: 'Student' })).toContainText(
    /Building trust\s*62/,
  )
  await page
    .getByRole('complementary', { name: 'Debug drawer' })
    .getByRole('button', { name: 'Reset', exact: true })
    .click()
})
