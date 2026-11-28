import { expect, test } from './test'

const encounters = [
  {
    manner: 'Starts with a story',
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
    manner: 'Chooses words carefully',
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
    manner: 'Keeps a timeline',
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
    await page.getByRole('radio', { name: new RegExp(visit.manner) }).check()
    await expect(
      page.getByText(
        `${visit.minutes} minutes · ${visit.findings} findings to uncover`,
      ),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Use text' }).click()
    await expect(page.getByRole('log').locator('.patient-message b').first()).toHaveText(visit.name)
    const portrait = page.getByAltText('Simulated patient')
    await expect(portrait).toHaveAttribute(
      'src',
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
    await page.reload()
    await expect(portrait).toHaveAttribute(
      'src',
      new RegExp('/patient/' + visit.folder + '/'),
    )
    await page.getByRole('button', { name: 'End interview' }).click()
    await expect(
      page.getByRole('heading', { name: `${visit.name}, ${visit.age}` }),
    ).toBeVisible()
    await expect(
      page.getByText(`The case: ${visit.diagnosis}`, { exact: true }),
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
