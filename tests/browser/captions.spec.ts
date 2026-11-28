import { test, expect } from '@playwright/test'
import { mockVoicePeer } from './mock-voice-peer'
import type { Snapshot, VisibleTurn } from '../../src/shared/session'

test('the live transcript replaces provisional words and merges early captions with the patient turn', async ({
  page,
}) => {
  let turns: VisibleTurn[] = []
  const snapshot = (): Snapshot => ({
    caseId: 'gp-001',
    id: 'caption-test',
    mode: 'voice',
    patient: { name: null, age: null },
    transcriptSpeakerName: 'Maria Keller',
    startedAt: Date.now() - 10000,
    endedAt: null,
    report: null,
    voiceError: null,
    turns,
  })
  let holdNextPoll = false
  let releasePoll!: () => void
  const releaseStaleRead = new Promise<void>((resolve) => {
    releasePoll = resolve
  })
  let receivedStaleRead!: () => void
  const startedStaleRead = new Promise<void>((resolve) => {
    receivedStaleRead = resolve
  })
  let endInputItem: string | undefined
  let finishReview!: () => void
  const reviewing = new Promise<void>((resolve) => {
    finishReview = resolve
  })
  await page.route(/\/api\/sessions(?:\/|$)/, async (route) => {
    if (route.request().method() === 'GET' && holdNextPoll) {
      holdNextPoll = false
      const stale = {
        ...snapshot(),
        voiceError: 'Late refresh overwrote debrief',
      }
      receivedStaleRead()
      await releaseStaleRead
      await route.fulfill({
        json: stale,
        headers: { 'x-captions-test': 'stale' },
      })
      return
    }
    if (route.request().url().endsWith('/end')) {
      endInputItem = route.request().postDataJSON().inputItemId
      await reviewing
      await route.fulfill({ json: { ...snapshot(), endedAt: Date.now() } })
      return
    }
    const response = route.request().url().endsWith('/connect')
      ? { sdp: 'mock' }
      : snapshot()
    return route.fulfill({ json: response })
  })
  await page.addInitScript(mockVoicePeer)
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const mic = new AudioContext().createMediaStreamDestination().stream
      Object.assign(window, {
        captionMicEnabled: () => mic.getAudioTracks()[0].enabled,
      })
      return mic
    }
  })
  await page.goto('/?lesson=gp-001-full')
  await page.getByRole('button', { name: 'Start interview' }).click()
  await expect(
    page.getByRole('button', { name: 'End interview' }),
  ).toBeEnabled()
  const emit = (event: object) =>
    page.evaluate(
      (e) =>
        (window as unknown as { emitCaption(e: object): void }).emitCaption(e),
      event,
    )
  const log = page.getByRole('log')
  await emit({ type: 'output_audio_buffer.started', response_id: 'patient' })
  await emit({ type: 'input_audio_buffer.speech_started', item_id: 'breath' })
  await emit({ type: 'input_audio_buffer.speech_stopped', item_id: 'breath' })
  await emit({ type: 'input_audio_buffer.committed', item_id: 'breath' })
  await emit({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'breath',
    transcript: '',
  })
  await expect(
    page.getByText('Patient speaking', { exact: true }),
  ).toBeVisible()
  await emit({ type: 'output_audio_buffer.stopped', response_id: 'patient' })
  await emit({ type: 'input_audio_buffer.committed', item_id: 'first' })
  await emit({
    type: 'conversation.item.input_audio_transcription.delta',
    item_id: 'first',
    delta: 'Roughly how many',
  })
  const newest = log.locator('.turn').last()
  await expect(newest).toContainText('Roughly how many')
  await emit({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'first',
    transcript: 'Roughly how many a day?',
  })
  await emit({
    type: 'response.created',
    response: { id: 'reply', metadata: { item: 'first' } },
  })
  await emit({ type: 'output_audio_buffer.started', response_id: 'reply' })
  await emit({
    type: 'response.output_audio_transcript.delta',
    response_id: 'reply',
    delta: 'About',
  })
  const question = newest.locator('.student-message')
  const reply = newest.locator('.patient-message')
  await expect(reply.locator('b')).toHaveText('Maria Keller')
  await expect(question.locator('p')).toHaveText('Roughly how many a day?')
  await expect(reply.getByText('speaking', { exact: true })).toBeVisible()
  await expect(reply.locator('p')).toHaveText('About')
  await emit({ type: 'output_audio_buffer.stopped', response_id: 'reply' })
  turns = [
    {
      id: 'first',
      createdAt: Date.now(),
      deliveredAt: Date.now(),
      input: 'voice',
      question: 'Tool interpretation only',
      inputTranscript: { status: 'completed', text: 'Roughly how many a day?' },
      emotion: 'neutral',
      status: 'delivered',
      text: 'About twenty.',
    },
  ]
  await expect(reply.locator('p')).toHaveText('About twenty.')
  await expect(reply.locator('b')).toHaveText('Maria Keller')
  await expect(reply.getByText('speaking', { exact: true })).toHaveCount(0)
  await expect(
    log.getByText('Roughly how many a day?', { exact: true }),
  ).toHaveCount(1)
  await expect(log).not.toContainText('Tool interpretation only')
  turns = [
    ...turns,
    {
      ...turns[0],
      id: 'exercise',
      question: "So you don't work out at all?",
      decisionQuestionSource: 'realtime_audio',
      inputTranscript: { status: 'completed', text: 'So you took water.' },
      text: "No, I don't really work out.",
    },
  ]
  await expect(
    log.getByText('So you took water.', { exact: true }),
  ).toBeVisible()
  await log
    .getByText('What the patient heard', { exact: true })
    .click({ timeout: 5000 })
  await expect(
    log.getByText("So you don't work out at all?", { exact: true }),
  ).toBeVisible()
  await emit({
    type: 'conversation.item.input_audio_transcription.failed',
    item_id: 'second',
  })
  await expect(log).toContainText('Speech transcript unavailable.')
  holdNextPoll = true
  await startedStaleRead
  await emit({ type: 'input_audio_buffer.speech_started', item_id: 'last' })
  // An older recognition result can arrive while a newer utterance is still in flight.
  await emit({
    type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'second',
    transcript: 'Previous turn.',
  })
  await emit({ type: 'input_audio_buffer.speech_stopped', item_id: 'last' })
  await page.getByRole('button', { name: 'End interview' }).click()
  const state = () =>
    page.evaluate(() => {
      const call = window as unknown as {
        captionMicEnabled(): boolean
        captionChannelOpen(): boolean
      }
      return [call.captionMicEnabled(), call.captionChannelOpen()]
    })
  try {
    await expect.poll(state).toEqual([false, true])
    await expect.poll(() => endInputItem).toBe('last')
    await emit({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'last',
      transcript: 'Thanks, Rudi.',
    })
    await expect(log).toContainText('Thanks, Rudi.')
  } finally {
    finishReview()
  }
  await expect.poll(state).toEqual([false, false])
  const staleArrived = page.waitForResponse(
    (response) => response.headers()['x-captions-test'] === 'stale',
  )
  releasePoll()
  await (await staleArrived).finished()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )
  await expect(page.getByText('Late refresh overwrote debrief')).toHaveCount(0)
})
