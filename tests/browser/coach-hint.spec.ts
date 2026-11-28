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

async function fresh(page: Page, query: string, exam = false) {
  await page.goto('/' + query)
  await page.evaluate((exam) => {
    localStorage.clear()
    sessionStorage.clear()
    if (exam) localStorage.setItem('rounds.exam.v1', '1')
  }, exam)
  await page.reload()
}

test('a hint for an untouched focus skill appears after the third question', async ({
  page,
}) => {
  await fresh(page, '?text&lesson=gp-001-full')
  await expect(
    page.getByRole('switch', { name: /Exam mode/ }),
  ).not.toBeChecked()
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  const hint = page.locator('.coach-hint')
  await ask(page, QUESTIONS.slice(0, 2))
  await expect(hint).toHaveCount(0)
  await ask(page, QUESTIONS.slice(2))
  // gp-001-full trains background and rapport; neither was touched. The
  // hint names the most important background question not asked yet.
  await expect(hint).toContainText('Not asked yet')
  await expect(hint).toContainText('How many cigarettes do you smoke a day')
  // Asking it is acting on the hint, so the hint leaves by itself.
  await ask(page, ['How many cigarettes do you smoke a day?'])
  await expect(hint).toHaveCount(0)
  // At most one hint per interview.
  await ask(page, ['Is there anything else?'])
  await page.waitForTimeout(500)
  await expect(hint).toHaveCount(0)
})

test('exam mode shows no hint', async ({ page }) => {
  await fresh(page, '?text&lesson=gp-001-full', true)
  await expect(page.getByRole('switch', { name: /Exam mode/ })).toBeChecked()
  await expect(page.getByText('No coach hints')).toBeVisible()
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
  await ask(page, ['Hello, I am Dr. Weber. Do you take any medicines?'])
  const hint = page.locator('.coach-hint')
  await expect(hint).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss hint' }).click()
  await expect(hint).toHaveCount(0)
  await page.getByRole('button', { name: 'Debug', exact: true }).click()
  await page.getByRole('button', { name: 'Show coach hint' }).click()
  await expect(hint).toBeVisible()
})
