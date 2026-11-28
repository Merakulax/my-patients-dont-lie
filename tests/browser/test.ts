import { test as base, type Page } from '@playwright/test'
export { expect, type Page } from '@playwright/test'

// Two steps sit between the interview and the debrief: the optional quiz,
// then the results reveal. Most specs test the debrief, so they pass straight
// through both. The quiz spec turns the first off with
// test.use({ passQuiz: false }), the reveal spec the second with
// test.use({ passReveal: false }).
export const skipQuiz = (page: Page) =>
  page.getByRole('region', { name: /quick questions before your score\?$/ })
export const leaveReveal = (page: Page) =>
  page.getByRole('dialog').getByRole('button', { name: 'Skip', exact: true })

// The sound check is collapsed to one row below Start; this opens it.
export async function openSoundCheck(page: Page) {
  const toggle = page.getByRole('button', { name: /^Sound check/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true')
    await toggle.click()
}

export const test = base.extend<{ passQuiz: boolean; passReveal: boolean }>({
  passQuiz: [true, { option: true }],
  passReveal: [true, { option: true }],
  page: async ({ page, passQuiz, passReveal }, use) => {
    if (passQuiz)
      await page.addLocatorHandler(skipQuiz(page), async (offer) => {
        await offer.getByRole('button', { name: 'Skip to score' }).click()
      })
    if (passReveal)
      await page.addLocatorHandler(leaveReveal(page), async (button) => {
        await button.click()
      })
    await use(page)
  },
})
