import type { Page } from '@playwright/test'

// A control picked before React has hydrated is reset when hydration finishes.
export const hydrated = (page: Page) =>
  page.waitForFunction(() => {
    const select = document.querySelector('select')
    return (
      !!select && Object.keys(select).some((k) => k.startsWith('__reactProps'))
    )
  })
