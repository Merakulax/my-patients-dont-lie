import { expect, test } from './test'
import { hydrated } from './hydrated'

const encounters = [
  {
    room: 'Room 2',
    difficulty: 'Easy',
    name: 'Iman Addo',
    age: 24,
    folder: '02',
    minutes: 5,
    findings: 13,
    finding: 'assoc.night',
    prompt: 'Does it wake you at night?',
    answer: 'kitchen clock',
    diagnosis: 'Suspected asthma',
  },
  {
    room: 'Room 3',
    difficulty: 'Moderate',
    name: 'Helga Martens',
    age: 74,
    folder: '03',
    minutes: 5,
    findings: 14,
    finding: 'hpi.duration',
    prompt: 'How long does the spinning last?',
    answer: 'twenty seconds',
    diagnosis: 'Suspected benign paroxysmal positional vertigo',
  },
  {
    room: 'Room 4',
    difficulty: 'Easy',
    name: 'Leon Imai',
    age: 37,
    folder: '04',
    minutes: 6,
    findings: 14,
    finding: 'hpi.aura',
    prompt: 'What happens to your vision before the headache?',
    answer: 'jagged line',
    diagnosis: 'Migraine with visual aura',
  },
]

for (const visit of encounters) {
  test(`interview and debrief with ${visit.name}`, async ({ page }) => {
    await page.goto('/?text')
    await hydrated(page)
    const lesson = page.getByRole('radio', {
      name: new RegExp(`${visit.room}\\b`),
    })
    await lesson.check()
    await expect(lesson).toBeChecked()
    await expect(
      page
        .locator('label', { has: lesson })
        .getByText(`${visit.difficulty} · ${visit.minutes} min`),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Use text' }).click()
    const speaker = page.getByRole('log').locator('.patient-message b').first()
    await expect(speaker).toHaveText('Patient')
    const face = page.getByRole('img', { name: /Simulated patient looking/ })
    await expect(face).toHaveAccessibleName(/attentive/i)
    await expect(face.locator('g')).toHaveAttribute('filter', /url\(#/)
    const portrait = face.locator('g > image')
    await expect(portrait).toHaveAttribute(
      'href',
      new RegExp('/patient/' + visit.folder + '/'),
    )
    await expect(
      page.getByRole('heading', { name: 'Patient', exact: true }),
    ).toBeVisible()
    await page.getByLabel('Your question').fill(visit.prompt)
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('log')).toContainText(visit.answer)
    await page
      .getByLabel('Your question')
      .fill('Can you confirm your name and age?')
    await page.getByLabel('Send question').click()
    await expect(page.getByRole('heading', { name: visit.name })).toBeVisible()
    await expect(speaker).toHaveText(visit.name)
    await page.reload()
    await expect(portrait).toHaveAttribute(
      'href',
      new RegExp('/patient/' + visit.folder + '/'),
    )
    await page.getByRole('button', { name: 'End interview' }).click()
    await expect(
      page.getByRole('heading', { name: `${visit.name}, ${visit.age}` }),
    ).toBeVisible()
    await expect(
      page.getByText(visit.diagnosis, { exact: true }),
    ).toBeVisible()
    const download = page.getByRole('link', { name: 'Export session' })
    const url = await download.getAttribute('href')
    const saved = await (await page.request.get(url!)).json()
    expect(
      saved.report.facts.find((f: { id: string }) => f.id === visit.finding)
        ?.credit,
    ).toBe(1)
    await expect(page.locator('.db-patient img')).toHaveAttribute(
      'src',
      '/patient/' + visit.folder + '/neutral.webp',
    )
  })
}
