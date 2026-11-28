import { test, expect } from '@playwright/test'

const endRoute = '**/api/sessions/*/end'
const failure = {
  status: 500,
  contentType: 'application/json',
  body: JSON.stringify({
    error: 'The session could not be saved. Please try again.',
  }),
}

test('a failed End is retried and the debrief appears', async ({ page }) => {
  let calls = 0
  await page.route(endRoute, (route) => {
    calls++
    return calls <= 2 ? route.fulfill(failure) : route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  expect(calls).toBe(3)
})

test('an End that keeps failing offers Try again instead of a live call', async ({
  page,
}) => {
  await page.route(endRoute, (route) => route.fulfill(failure))
  await page.goto('/')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'End interview' }).click()
  const retry = page.getByRole('button', { name: 'Try again' })
  await expect(retry).toBeVisible()
  await expect(page.locator('main .alert')).toContainText('could not be saved')
  await expect(page.getByText('Finishing').first()).toBeVisible()
  await expect(page.getByLabel('Your question')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Start over without saving' }),
  ).toBeVisible()
  await page.unroute(endRoute)
  await retry.click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
})

test('an End the server refuses is not retried and the student can start over', async ({
  page,
}) => {
  let calls = 0
  await page.route(endRoute, (route) => {
    calls++
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Session not found.' }),
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'End interview' }).click()
  const over = page.getByRole('button', { name: 'Start over without saving' })
  await expect(over).toBeVisible()
  await expect(page.getByText('This interview cannot be saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  expect(calls).toBe(1)
  await over.click()
  await expect(page.getByRole('button', { name: 'Use text' })).toBeVisible()
  await expect(page.locator('main .alert')).toHaveCount(0)
})
