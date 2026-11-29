import { expect, test } from './test'

test('speech artwork stays clear of the nose throughout all four patient performances', async ({
  page,
}) => {
  await page.goto('/?text')
  const results = await page.evaluate(async () => {
    // Verified in the 768 x 512 reference portraits, including the skin just
    // beneath the nostrils where the old speech plates duplicated the nose.
    const regions = [
      { path: '/patient', x: 357, width: 61, bottom: 248 },
      { path: '/patient/02', x: 361, width: 53, bottom: 227 },
      { path: '/patient/03', x: 369, width: 52, bottom: 226 },
      { path: '/patient/04', x: 367, width: 53, bottom: 245 },
    ]
    return Promise.all(
      regions.map(async ({ path, x, width, bottom }) => {
        const image = new Image()
        image.src = path + '/motion/performance.webp'
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(image, 0, 0)
        const columns = image.width / 176
        const rows = image.height / 112 - 1 // The last row holds the eyelids.
        let maxAlpha = 0
        for (let row = 0; row < rows; row++) {
          for (let column = 0; column < columns; column++) {
            const roi = ctx.getImageData(
              176 * column + x - 308,
              112 * row,
              width,
              bottom - 215,
            )
            for (let i = 3; i < roi.data.length; i += 4)
              maxAlpha = Math.max(maxAlpha, roi.data[i])
          }
        }
        return { path, maxAlpha, columns, rows }
      }),
    )
  })
  for (const result of results) {
    expect(result.columns).toBeGreaterThanOrEqual(21)
    expect(result.rows).toBeGreaterThanOrEqual(5)
    expect(result.maxAlpha, result.path).toBe(0)
  }
})

test('reduced motion holds the whole face still after a delivered cue', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const face = page.locator('.stage [role=img]')
  await expect(face.locator('g[filter]')).toBeVisible()
  await expect(face).toHaveAccessibleName(/guarded/)
  const first = await face.screenshot()
  await page.clock.install()
  await page.clock.runFor(7200)
  expect(await face.screenshot()).toEqual(first)
})

test('an unavailable motion atlas retains the photographic expression', async ({
  page,
}) => {
  await page.route('**/motion/performance.webp', (route) => route.abort())
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const face = page.locator('.stage [role=img]')
  await expect(face.locator('g > image')).toHaveAttribute(
    'href',
    '/patient/guarded.webp',
  )
  await page.getByLabel('Your question').fill('What do you do for work?')
  await page.getByLabel('Send question').click()
  await expect(face.locator('g > image')).toHaveAttribute(
    'href',
    '/patient/concerned.webp',
  )
  await expect(face.locator('g[filter]')).toHaveCount(0)
})
