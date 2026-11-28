import { test, expect, openSoundCheck } from './test'
import { hydrated } from './hydrated'
import { readFileSync } from 'node:fs'
import { installRoomMicrophone } from './room-microphone'

test('a student can interview, review evidence and download a frozen record', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const feed = page.getByRole('log')
  await expect(feed).toContainText('My wife made me come')
  await page
    .getByLabel('Your question')
    .fill('Are you allergic to any medicines?')
  await page.getByLabel('Send question').click()
  await expect(feed).toContainText('Penicillin')
  const key = await page.evaluate(() =>
    sessionStorage.getItem('rounds.interview'),
  )
  const record = '/api/sessions/' + key
  expect((await context.request.get(record + '/export')).status()).toBe(409)
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  const data = await (await context.request.get(record + '/export')).json()
  expect(
    data.turns.filter(
      (t: { deliveredAt: number | null }) => t.deliveredAt !== null,
    ),
  ).toHaveLength(2)
  expect(
    data.report.facts.find((f: { id: string }) => f.id === 'allergy.penicillin')
      .credit,
  ).toBe(1)
  expect(data.report.timeline[1].question).toBe(
    'Are you allergic to any medicines?',
  )
  expect(data.authHash).toBeUndefined()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  expect(
    (await (await context.request.post(record + '/end', { data: {} })).json())
      .endedAt,
  ).toBe(data.endedAt)
  expect(
    (
      await context.request.post(record + '/turn', {
        data: { id: 'late', text: 'Do you smoke?' },
      })
    ).status(),
  ).toBe(409)
  await page.getByRole('button', { name: 'Start next case' }).first().click()
  await expect(
    page.getByRole('button', { name: 'Start interview' }),
  ).toBeEnabled()
  expect(errors).toEqual([])
})

test('microphone refusal keeps text practice available', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Microphone access was denied',
  )
  await page.getByRole('button', { name: 'Use text' }).click()
  await expect(page.getByRole('log')).toContainText('My wife made me come')
  await page.getByRole('button', { name: 'End interview' }).click()
})

test('live Realtime receives a synthetic spoken question and returns audible case evidence', async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.ROUNDS_TEST_WAV,
    'Set ROUNDS_TEST_WAV to an English allergy question to exercise the paid Realtime API.',
  )
  test.setTimeout(300000)
  const wave = readFileSync(process.env.ROUNDS_TEST_WAV!).toString('base64')
  await page.addInitScript(installRoomMicrophone, wave)
  await page.addInitScript(() => {
    // Count real playback starts so the test can barge in during an audible answer.
    const openChannel = RTCPeerConnection.prototype.createDataChannel
    RTCPeerConnection.prototype.createDataChannel = function (label, options) {
      const channel = openChannel.call(this, label, options)
      const telemetry = {
        starts: 0,
        captionEvents: [] as { type: string; id: string; text?: string }[],
      }
      Object.assign(window, { testPlayback: telemetry })
      channel.addEventListener('message', (event) => {
        const data = JSON.parse(event.data)
        if (
          data.type.startsWith('conversation.item.input_audio_transcription.')
        )
          telemetry.captionEvents.push({
            type: data.type.split('.').at(-1),
            id: data.item_id,
            text: data.transcript,
          })
        if (data.type === 'output_audio_buffer.started') telemetry.starts++
      })
      return channel
    }
  })
  try {
    await page.goto('/?text&lesson=gp-001-full')
    await hydrated(page)
    await openSoundCheck(page)
    await page.getByRole('combobox', { name: 'Voice control' }).selectOption('hands-free')
    await page.getByRole('button', { name: 'Start interview' }).click()
    await expect
      .poll(
        () => page.evaluate(() => sessionStorage.getItem('rounds.interview')),
        { timeout: 35000 },
      )
      .toBeTruthy()
    const key = await page.evaluate(() =>
      sessionStorage.getItem('rounds.interview'),
    )
    const record = '/api/sessions/' + key
    const snapshot = async () => (await context.request.get(record)).json()
    const playbackCount = () =>
      page.evaluate(
        () =>
          (window as unknown as { testPlayback: { starts: number } })
            .testPlayback.starts,
      )
    async function typeQuestion(question: string) {
      await page.getByLabel('Your question').fill(question)
      await page.getByLabel('Send question').click()
    }
    async function ask(question: string) {
      const previousId = (await snapshot()).turns.at(-1)?.id
      await typeQuestion(question)
      await expect
        .poll(
          async () => {
            const last = (await snapshot()).turns.at(-1)
            return last?.id !== previousId &&
              last?.question === question &&
              last.status === 'delivered'
              ? last.text
              : ''
          },
          { timeout: 35000 },
        )
        .toMatch(/\S/)
      return (await snapshot()).turns.at(-1).text as string
    }
    const speak = () => page.evaluate(() => window.roomMic.speak())
    await expect
      .poll(async () => (await snapshot()).turns[0]?.status, { timeout: 35000 })
      .toBe('delivered')
    // Noise alone must allow the opening to finish. Ask the reference question in quiet first.
    expect(
      (await snapshot()).turns.filter((t: { input: string }) => t.input === 'voice'),
    ).toHaveLength(0)
    await page.evaluate(() => window.roomMic.setNoise(false))
    await speak()
    await expect
      .poll(
        async () => {
          const last = (await snapshot()).turns.at(-1)
          return last?.input === 'voice' && last.status === 'delivered'
            ? last.text
            : ''
        },
        { timeout: 35000 },
      )
      .toMatch(/penicillin/i)
    const firstVoice = (await snapshot()).turns.find(
      (turn: { input: string }) => turn.input === 'voice',
    )
    expect(firstVoice.inputTranscript?.status).toBe('completed')
    const finalCaption = firstVoice.inputTranscript.text
    expect(finalCaption).toMatch(/allerg/i)
    expect(finalCaption).toMatch(/medici|medicat|drug/i)
    await expect(page.getByRole('log')).toContainText(finalCaption)
    const events = await page.evaluate(
      () =>
        (
          window as unknown as {
            testPlayback: {
              captionEvents: { type: string; id: string; text?: string }[]
            }
          }
        ).testPlayback.captionEvents,
    )
    expect(
      events.some(
        (e) =>
          e.id === firstVoice.id &&
          e.type === 'completed' &&
          e.text === finalCaption,
      ),
    ).toBe(true)
    expect(
      events.some((e) => e.id === firstVoice.id && e.type === 'delta'),
    ).toBe(true)
    await ask(
      'What happened when you took penicillin, and how old were you then?',
    )
    const baseline = await playbackCount()
    await typeQuestion('Hmm.')
    await expect
      .poll(async () => (await snapshot()).turns.at(-1)?.status)
      .toBe('listening')
    await expect(page.locator('footer')).toContainText('Listening')
    expect(await playbackCount()).toBe(baseline)
    const greeting = 'Hi, this is Alex. Could you confirm your name, please?'
    await ask(greeting)
    const marriage = 'Would you describe yourself as married?'
    expect(await ask(marriage)).toMatch(/wife|married|spouse|\byes\b|\bi am\b/i)
    const presenting =
      'Tell me in your own words, what made you come to hospital?'
    expect(await ask(presenting)).toMatch(/chest|tight|pressure/i)
    await ask(
      'This is confidential. Is it okay if I ask what you were hoping for today?',
    )
    await ask('Let me check I understand. Do you have any worries about this?')
    const tobacco = 'Would it be okay if I asked whether you smoke at all?'
    const broad = await ask(tobacco)
    expect(broad).toMatch(
      /yes|yeah|occasionally|now and then|smok|cigarette|i do/i,
    )
    expect(broad).not.toMatch(
      /twenty|thirty|\b(?:20|30)\b|pack a day|pack per day/i,
    )
    const repeated = await ask(tobacco)
    expect(repeated).toMatch(/yes|yeah|smok|cigarette|i do/i)
    expect(repeated).not.toMatch(/twenty|thirty|\b(?:20|30)\b|pack a day/i)
    const frequency = await ask(
      'Are you a regular smoker or occasional smoker?',
    )
    expect(frequency).toMatch(/regular|every day|daily|each day/i)
    expect(frequency).not.toMatch(
      /twenty|thirty|\b(?:20|30)\b|pack a day|decades/i,
    )
    const quantity = 'Roughly how many would you go through on a typical day?'
    expect(await ask(quantity)).toMatch(/twenty|\b20\b|pack/i)
    const duration = 'And how long has that been part of your life?'
    expect(await ask(duration)).toMatch(/thirty|\b30\b|three decades/i)
    expect(await ask('Alright, thank you very much.')).not.toHaveLength(0)
    // Repeat the same question over fan noise and key taps, this time during playback.
    await page.evaluate(() => window.roomMic.setNoise(true))
    const beforeWork = await playbackCount()
    await typeQuestion('What do you do for work?')
    await page.waitForFunction(
      (previous) =>
        (window as unknown as { testPlayback: { starts: number } }).testPlayback
          .starts > previous,
      beforeWork,
    )
    // End as the final reply finishes, before the background acknowledgment request reaches the server.
    const endedPlayback = new Promise<void>((resolve) => {
      void page.route('**/heard', async (route) => {
        resolve()
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{}',
        })
      })
    })
    await speak()
    await endedPlayback
    await page.getByRole('button', { name: 'End interview' }).click()
    await expect(
      page.getByRole('link', { name: 'Export session' }),
    ).toBeVisible({ timeout: 35000 })
    const data = await (
      await context.request.get('/api/sessions/' + key + '/export')
    ).json()
    expect(
      data.report.dimensions.find(
        (dimension: { name: string }) => dimension.name === 'Opening',
      ).score,
    ).toBe(5)
    const interrupted = data.turns.find((t: { question: string }) =>
      t.question.includes('for work'),
    )
    const filler = data.turns.find(
      (t: { question: string }) => t.question === 'Hmm.',
    )
    expect(filler.status).toBe('listening')
    expect(filler.responseId).toBeUndefined()
    expect(filler.deliveredAt).toBeNull()
    expect(interrupted.status).toBe('interrupted')
    expect(interrupted.deliveredAt).toBeNull()
    expect(
      data.report.facts.find((f: { id: string }) => f.id === 'soc.occupation')
        .revealedAt,
    ).toBeNull()
    expect(data.turns.at(-1).status).toBe('delivered')
    expect(data.turns.at(-1).inputTranscript?.text).toMatch(/allerg/i)
    expect(data.turns.at(-1).inputTranscript?.text).toMatch(/medici|medicat|drug/i)
    const reply = data.turns.find((t: { input: string }) => t.input === 'voice')
    expect(reply.inputTranscript).toEqual({
      status: 'completed',
      text: finalCaption,
    })
    expect(
      data.report.timeline.find(
        (entry: { id: string }) => entry.id === reply.id,
      ).question,
    ).toBe(finalCaption)
    expect(reply.callId).toBeTruthy()
    expect(reply.decisionQuestionSource).toBe('realtime_audio')
    expect(reply.status).toBe('delivered')
    expect(reply.heardAt).toBeGreaterThan(0)
    type Evidence = { part: number; turnId: string; quote: string }
    type FrozenTurn = {
      id: string
      question: string
      say: string
      status: string
      audit?: {
        status: string
        supported: { id: string; part: number; quote: string }[]
      }
      release: { permissions: { id: string; kind: string; meaning: string }[] }
    }
    type Finding = {
      id: string
      disclosureFraction: number
      credit: number
      sources: Evidence[]
    }
    const turns: FrozenTurn[] = data.turns
    const facts: Finding[] = data.report.facts
    const broadTurn = turns.find((t) => t.question === tobacco)!
    const amountTurn = turns.find((t) => t.question === quantity)!
    expect(
      broadTurn.release.permissions.find((p) => p.id === 'soc.smoking')?.kind,
    ).toBe('deflected')
    expect(
      amountTurn.release.permissions.find((p) => p.id === 'soc.smoking')?.kind,
    ).toBe('revealed')
    for (const fact of facts) {
      for (const citation of fact.sources) {
        const source = turns.find((t) => t.id === citation.turnId)!
        expect(source.status).toBe('delivered')
        expect(source.audit?.status).toBe('verified')
        expect(citation.quote.trim()).toBeTruthy()
        expect(source.say).toContain(citation.quote)
        expect(source.audit?.supported).toContainEqual({
          id: fact.id,
          part: citation.part,
          quote: citation.quote,
        })
      }
    }
    const smoking = facts.find((f) => f.id === 'soc.smoking')!
    expect(smoking.sources.find((s) => s.part === 0)?.turnId).toBe(
      amountTurn.id,
    )
    expect(smoking.sources.some((s) => s.turnId === broadTurn.id)).toBe(false)
    const durationTurn = turns.find((t) => t.question === duration)!
    if (durationTurn.audit?.status === 'unavailable') {
      expect(data.report.speechReview.provisional).toBe(true)
      expect(data.report.speechReview.issues).toContainEqual(
        expect.objectContaining({ turnId: durationTurn.id, status: 'unavailable' }),
      )
      expect(smoking.sources.some((s) => s.turnId === durationTurn.id)).toBe(false)
      expect(smoking.disclosureFraction).toBe(smoking.sources.length / 2)
    } else {
      expect(smoking.disclosureFraction).toBe(1)
      expect(smoking.sources).toHaveLength(2)
    }
    const allergy = facts.find((f) => f.id === 'allergy.penicillin')!
    expect(allergy.sources).toHaveLength(2)
    expect(allergy.credit).toBe(1)
    const household = facts.find((f) => f.id === 'soc.living')!
    expect(household.sources.length).toBeGreaterThan(0)
    expect(household.disclosureFraction).toBe(household.sources.length / 2)
    console.log(
      JSON.stringify({
        liveCase: data.profile,
        completedTurns: data.turns.length,
        firstAudibleMs: reply.latencyMs,
        modelQuestion: reply.question,
        deliveredLine: reply.say,
      }),
    )
  } finally {
    const end = page.getByRole('button', { name: 'End interview' })
    if (await end.isVisible()) await end.click()
  }
})

test('Rudi responds to a work reflection and a goodbye, and leaves a filler alone', async ({
  page,
  context,
}) => {
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const log = page.getByRole('log')
  await expect(log).toContainText('My wife made me come')
  async function ask(question: string) {
    await page.getByLabel('Your question').fill(question)
    const returned = page.waitForResponse(
      (response) =>
        response.url().endsWith('/turn') &&
        response.request().method() === 'POST',
    )
    await page.getByLabel('Send question').click()
    const response = await (await returned).json()
    await expect(log).toContainText(question)
    return response.turns.at(-1)
  }
  await ask('What do you do for work?')
  const concern = await ask(
    "I'm worried about what this could mean for your job.",
  )
  expect(concern.text).toMatch(/work|job|driv|shift|licen[cs]e/i)
  const backchannel = await ask('Hmm.')
  expect(backchannel.text).toBe('')
  const closing = await ask('Alright, thank you very much.')
  expect(closing.text).toMatch(/welcome|thank|bye|see you|alright/i)
  const key = await page.evaluate(() =>
    sessionStorage.getItem('rounds.interview'),
  )
  await page.getByRole('button', { name: 'End interview' }).click()
  await expect(page.getByRole('link', { name: 'Export session' })).toBeVisible()
  const frozen = await (
    await context.request.get('/api/sessions/' + key + '/export')
  ).json()
  expect(frozen.turns.at(-2).decision.isQuestion).toBe(false)
  expect(frozen.turns.at(-2).decision.lines).toEqual([])
  expect(frozen.turns.at(-2).status).toBe('listening')
})

test('the bubbles and the name plate say Patient until the patient gives their name', async ({
  page,
}) => {
  await page.goto('/?text&lesson=gp-001-full')
  await page.getByRole('button', { name: 'Use text' }).click()
  const log = page.getByRole('log')
  await expect(log).toContainText('My wife made me come')
  const speaker = log.locator('.patient-message b').first()
  await expect(speaker).toHaveText('Patient')
  await page.reload()
  await expect(speaker).toHaveText('Patient')
  await expect(page.getByRole('heading', { name: 'Patient', exact: true })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Rudi')
  await expect(page.locator('body')).not.toContainText('56')
  await expect(page.locator('footer')).toContainText('Ready for your question')
  await page
    .getByLabel('Your question')
    .fill('Can you confirm your name and date of birth?')
  await page.getByLabel('Send question').click()
  await expect(
    page.getByRole('heading', { name: 'Rudi Kappel' }),
  ).toBeVisible()
  await expect(speaker).toHaveText('Rudi Kappel')
  await expect(page.locator('.identity')).toContainText('56 years old')
  await page.getByRole('button', { name: 'End interview' }).click()
})
