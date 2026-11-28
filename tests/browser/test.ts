import { test as base, type Page } from '@playwright/test'
export { expect, type Page } from '@playwright/test'

// The results reveal sits between the interview and the debrief. Most specs
// test the debrief, so they pass straight through it. The reveal spec turns
// this off with test.use({ passReveal: false }).
export const leaveReveal = (page: Page) =>
  page.getByRole('dialog').getByRole('button', { name: 'Skip', exact: true })

// The sound check is collapsed to one row below Start; this opens it.
export async function openSoundCheck(page: Page) {
  const toggle = page.getByRole('button', { name: /^Sound check/ })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true')
    await toggle.click()
}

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
