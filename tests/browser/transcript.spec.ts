import { expect, test } from '@playwright/test'

for (const width of [1280, 390]) {
  test(`a long text transcript keeps the newest exchange in view at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await page.getByRole('button', { name: 'Use text' }).click()

    const log = page.getByRole('log', { name: 'Interview transcript' })
    const opening = log.getByText(/My wife made me come/)
    const input = page.getByLabel('Your question')
    const panel = page.locator('.transcript')
    await expect(opening).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Case brief' })).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    const panelHeight = await panel.evaluate(el => el.clientHeight)
    const inputTop = () =>
      input.evaluate(el => el.getBoundingClientRect().top + window.scrollY)
    const initialInputTop = await inputTop()

    const questions = [
      'How are you feeling?',
      'When did the pain start?',
      'Where does it hurt?',
      'What do you do for work?',
      'Do you smoke?',
      'Are you allergic to any medicines?',
    ]
    for (const question of questions) {
      await input.fill(question)
      await page.getByLabel('Send question').click()
      await expect(log.getByText(question, { exact: true })).toBeVisible()
    }

    await expect(log).toContainText('Penicillin')
    expect(await panel.evaluate(el => el.clientHeight)).toBe(panelHeight)
    expect(await inputTop()).toBe(initialInputTop)
    await log.scrollIntoViewIfNeeded()
    const newest = log.locator('.turn').first()
    await expect(newest.locator('p')).toHaveText([
      'Are you allergic to any medicines?',
      /Penicillin/,
    ])
    await expect(newest).toBeInViewport({ ratio: 1 })
    await expect(opening).not.toBeInViewport()
    await log.focus()
    await log.press('End')
    await expect(opening).toBeInViewport({ ratio: 1 })
  })
}
