import { test, expect } from '@playwright/test'

test('without ?debug=1 there is no drawer and no debug request', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.waitForTimeout(2500)
  await expect(
    page.getByRole('button', { name: 'Debug', exact: true }),
  ).toHaveCount(0)
  expect(requests.filter((u) => u.includes('/debug'))).toEqual([])
})

test('with ?debug=1 the Turns section shows the question', async ({ page }) => {
  await page.goto('/?debug=1&text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const feed = page.getByRole('log')
  await expect(feed).toContainText('My wife made me come')
  await page
    .getByLabel('Your question')
    .fill('Are you allergic to any medicines?')
  await page.getByLabel('Send question').click()
  await expect(feed).toContainText('Penicillin')
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  const drawer = page.getByRole('complementary', { name: 'Debug drawer' })
  const turns = drawer.getByRole('region', { name: 'Turns' })
  await expect(
    turns
      .getByText('Are you allergic to any medicines?')
      .or(turns.getByText('Debug data is off on the server')),
  ).toBeVisible()
  await expect(drawer.getByRole('region', { name: 'Audio' })).toContainText(
    'No call',
  )
  await expect(
    page.getByRole('button', { name: 'End interview' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Debug', exact: true }),
  ).toBeVisible()
})

test('the drawer stops polling once the interview has ended', async ({
  page,
}) => {
  await page.goto('/?debug=1&text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await page.waitForTimeout(1500)
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.waitForTimeout(3000)
  expect(requests.filter((u) => u.includes('/debug'))).toEqual([])
})
