import { test, expect, type Page } from './test'

test.use({ passQuiz: false })

async function interview(page: Page) {
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const feed = page.getByRole('log')
  await expect(feed).toContainText('My wife made me come')
  for (const q of ['Which day did it start?', 'Do you smoke?']) {
    await page.getByLabel('Your question').fill(q)
    await page.getByLabel('Send question').click()
    await expect(feed).toContainText(q)
    await page.waitForTimeout(400)
  }
  await page.getByRole('button', { name: 'End interview' }).click()
}

async function answer(page: Page, n: number) {
  await expect(page.getByText(`${n} of 5`, { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await page.getByRole('radio').first().check()
  await page.getByRole('button', { name: 'Check answer' }).click()
  await expect(page.getByText(/^(Right\.|Not quite\.)$/)).toBeVisible()
}

test('the student takes the quiz, can reload half way, and sees how it counted', async ({
  page,
}) => {
  await interview(page)
  await expect(
    page.getByRole('heading', {
      name: /quick questions before your score\?$/,
    }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Start quiz' }).click()
  await answer(page, 1)
  await page.getByRole('button', { name: 'Next question' }).click()
  await answer(page, 2)
  // A reload picks up at the next open question.
  await page.reload()
  for (const n of [3, 4, 5]) {
    await answer(page, n)
    if (n < 5) await page.getByRole('button', { name: 'Next question' }).click()
  }
  await page.getByRole('button', { name: 'Finish quiz' }).click()
  await page.getByRole('button', { name: 'See your results' }).click()
  const card = page.locator('.quiz-result')
  await expect(card.getByRole('heading', { name: 'Quiz bonus' })).toBeVisible()
  await expect(card).toContainText(/\+\d+ quiz/)
  await expect(card).toContainText(/\d of 5 right/)
  await card.getByText('Review your answers').click()
  await expect(card.getByRole('listitem')).toHaveCount(5)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(card).toContainText(/\d of 5 right/)
})

test.describe('with the reveal', () => {
  test.use({ passReveal: false })
  test('after the quiz the student sees its result, then the reveal carries the bonus', async ({
    page,
  }) => {
    await interview(page)
    await page.getByRole('button', { name: 'Start quiz' }).click()
    for (const n of [1, 2, 3, 4, 5]) {
      await answer(page, n)
      if (n < 5)
        await page.getByRole('button', { name: 'Next question' }).click()
    }
    await page.getByRole('button', { name: 'Finish quiz' }).click()
    const done = page.getByRole('heading', { name: /^\d of 5 right$/ })
    await expect(done).toBeFocused()
    await page.getByRole('button', { name: 'See your results' }).click()
    // The reveal opens straight after, and its rings name the quiz bonus.
    await expect(
      page.getByRole('heading', { name: 'Interview complete' }),
    ).toBeVisible()
    await expect(
      page.getByRole('img', { name: /plus \d+ quiz bonus points/ }),
    ).toBeVisible()
  })

  test('a reload half way through the quiz still ends in the reveal', async ({
    page,
  }) => {
    await interview(page)
    await page.getByRole('button', { name: 'Start quiz' }).click()
    await answer(page, 1)
    await page.reload()
    for (const n of [2, 3, 4, 5]) {
      await answer(page, n)
      if (n < 5)
        await page.getByRole('button', { name: 'Next question' }).click()
    }
    await page.getByRole('button', { name: 'Finish quiz' }).click()
    await page.getByRole('button', { name: 'See your results' }).click()
    await expect(
      page.getByRole('heading', { name: 'Interview complete' }),
    ).toBeVisible()
  })
})

test('skipping part way through scores the interview alone', async ({
  page,
}) => {
  await interview(page)
  await page.getByRole('button', { name: 'Start quiz' }).click()
  await answer(page, 1)
  await page.getByRole('button', { name: 'Skip to score' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Quiz skipped' }),
  ).toBeVisible()
})

test('the quiz fits a phone and works by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await interview(page)
  await page.getByRole('button', { name: 'Start quiz' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('1 of 5', { exact: true })).toBeVisible()
  // Tab to the answers, pick with the arrow keys, then check.
  await page.getByRole('radio').first().focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio').nth(1)).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Check answer' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('button', { name: 'Next question' }),
  ).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
