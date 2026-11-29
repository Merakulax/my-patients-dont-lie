import { test, expect, type Page } from './test'

const ask = async (page: Page, questions: string[]) => {
  for (const q of questions) {
    await page.getByLabel('Your question').fill(q)
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('log')).toContainText(q)
  }
}
const QUESTIONS = [
  'Can you tell me more about the chest pain?',
  'When did it start?',
  'Does it get worse when you walk?',
]

async function fresh(page: Page, query: string) {
  await page.goto('/' + query)
  await page.evaluate(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  await page.reload()
}

test('a hint for an untouched focus skill appears after the third question', async ({
  page,
}) => {
  await fresh(page, '?text&lesson=gp-001-full')
  await expect(page.getByRole('switch', { name: 'Coach hints' })).toBeChecked()
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  const hint = page.locator('.coach-hint')
  await ask(page, QUESTIONS.slice(0, 2))
  await expect(hint).toHaveCount(0)
  await ask(page, QUESTIONS.slice(2))
  // gp-001-full trains background and rapport; neither was touched. The
  // hint names the most important background question not asked yet.
  await expect(hint).toContainText('Not asked yet')
  await expect(hint).toContainText(
    'Do you smoke, or have you smoked in the past?',
  )
  // Asking it is acting on the hint, so the hint leaves by itself.
  await ask(page, ['Do you smoke, or have you smoked in the past?'])
  await expect(hint).toHaveCount(0)
  // At most one hint per interview.
  await ask(page, ['Is there anything else?'])
  await page.waitForTimeout(500)
  await expect(hint).toHaveCount(0)
})

test('with coach hints switched off there is no hint', async ({ page }) => {
  await fresh(page, '?text&lesson=gp-001-full')
  const hints = page.getByRole('switch', { name: 'Coach hints' })
  await hints.click()
  await expect(hints).not.toBeChecked()
  // The choice stays on this device.
  await page.reload()
  await expect(hints).not.toBeChecked()
  await expect(page.getByText('Off, like an exam')).toBeVisible()
  await page.getByRole('button', { name: 'Use text' }).click()
  await ask(page, QUESTIONS)
  await page.waitForTimeout(500)
  await expect(page.locator('.coach-hint')).toHaveCount(0)
})

test('debug mode forces the hint after the first question and from the drawer', async ({
  page,
}) => {
  await fresh(page, '?debug=1&text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  await ask(page, [
    'Hello, I am Dr. Weber. Can you confirm your name? Do you take any medicines?',
  ])
  const hint = page.locator('.coach-hint')
  // Introduced and asked about medicines: the hint moves on to what is left.
  await expect(hint).toContainText('Do you smoke, or have you smoked')
  await page.getByRole('button', { name: 'Dismiss hint' }).click()
  await expect(hint).toHaveCount(0)
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await page.getByRole('button', { name: 'Show coach hint' }).click()
  await expect(hint).toBeVisible()
})
