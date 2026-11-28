import { expect, test } from '@playwright/test'

for (const width of [1280, 390]) {
  test(`a long text transcript keeps the newest exchange in view at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/?text&lesson=gp-001-full')
    await page.getByRole('button', { name: 'Use text' }).click()

    const log = page.getByRole('log', { name: 'Interview transcript' })
    const opening = log.getByText(/My wife made me come/)
    const input = page.getByLabel('Your question')
    const panel = page.locator('.transcript')
    await expect(opening).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Case brief' })).toHaveCount(0)
    await page.evaluate(() => document.fonts.ready)
    const newest = log.locator('.turn').last()
    const bottomGap = () =>
      log.evaluate(el => {
        const lastRow = el.lastElementChild!.getBoundingClientRect()
        return Math.abs(el.getBoundingClientRect().bottom - lastRow.bottom)
      })
    await expect.poll(bottomGap).toBeLessThanOrEqual(1)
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
    async function ask(question: string) {
      await input.fill(question)
      await page.getByLabel('Send question').click()
      await expect(log.getByText(question, { exact: true })).toBeVisible()
    }
    for (const question of questions) await ask(question)

    await expect(log).toContainText('Penicillin')
    expect(await panel.evaluate(el => el.clientHeight)).toBe(panelHeight)
    expect(await inputTop()).toBe(initialInputTop)
    await log.scrollIntoViewIfNeeded()
    await expect(newest.locator('p')).toHaveText([
      'Are you allergic to any medicines?',
      /Penicillin/,
    ])
    await expect(newest.locator('p').last()).toBeInViewport({ ratio: 1 })
    await expect.poll(bottomGap).toBeLessThanOrEqual(1)
    await expect(opening).not.toBeInViewport()
    await log.press('Home')
    await expect(opening).toBeInViewport({ ratio: 1 })
    await ask('Do you take any medicines?')
    await log.scrollIntoViewIfNeeded()
    await expect(opening).toBeInViewport({ ratio: 1 })
    await expect(newest).not.toBeInViewport()

    await log.press('End')
    await expect.poll(bottomGap).toBeLessThanOrEqual(1)
    await ask('Is there anything else you would like to tell me?')
    await log.scrollIntoViewIfNeeded()
    await expect.poll(bottomGap).toBeLessThanOrEqual(1)
  })
}
