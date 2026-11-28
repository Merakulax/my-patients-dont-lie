import { test as base, type Page } from '@playwright/test'
export { expect, type Page } from '@playwright/test'

// The optional quiz sits between the interview and the score. Most specs
// test the score, so they skip it. The quiz spec turns this off with
// test.use({ passQuiz: false }).
export const skipQuiz = (page: Page) =>
  page.getByRole('region', { name: 'Five quick questions before your score?' })

export const test = base.extend<{ passQuiz: boolean }>({
  passQuiz: [true, { option: true }],
  page: async ({ page, passQuiz }, use) => {
    if (passQuiz)
      await page.addLocatorHandler(skipQuiz(page), async (offer) => {
        await offer.getByRole('button', { name: 'Skip to score' }).click()
      })
    await use(page)
  },
})
