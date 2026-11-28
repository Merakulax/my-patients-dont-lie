import { test as base, type Page } from '@playwright/test'
export { expect, type Page } from '@playwright/test'

// The results reveal sits between the interview and the debrief. Most specs
// test the debrief, so they pass straight through it. The reveal spec turns
// this off with test.use({ passReveal: false }).
export const leaveReveal = (page: Page) =>
  page.getByRole('button', {
    name: /^(Skip to the debrief|See the full debrief)$/,
  })

export const test = base.extend<{ passReveal: boolean }>({
  passReveal: [true, { option: true }],
  page: async ({ page, passReveal }, use) => {
    if (passReveal)
      await page.addLocatorHandler(leaveReveal(page), async (button) => {
        await button.click()
      })
    await use(page)
  },
})
