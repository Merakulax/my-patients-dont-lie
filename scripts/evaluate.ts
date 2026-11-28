import { readFileSync } from 'node:fs'
import { loadCase, type HistoryTurn, type PatientCase } from '../src/engine'
import { evaluate, quickScope } from '../src/scoring'

function main() {
  const file = process.argv[2]
  if (!file)
    throw new Error('Pass the path to an exported Rounds session JSON file.')
  const record = JSON.parse(readFileSync(file, 'utf8'))
  let patientCase: PatientCase
  try {
    if (record.version !== 1 || typeof record.profile !== 'string')
      throw new Error()
    patientCase = loadCase(record.profile)
  } catch {
    throw new Error(
      'This evaluator requires a version 1 session of a case in cases/.',
    )
  }
  if (!Number.isFinite(record.startedAt) || !Number.isFinite(record.endedAt))
    throw new Error('Finish the interview before evaluating.')
  if (
    !Array.isArray(record.turns) ||
    !record.turns.every(
      (t: HistoryTurn) =>
        t &&
        typeof t.id === 'string' &&
        Number.isFinite(t.createdAt) &&
        (t.deliveredAt === null || Number.isFinite(t.deliveredAt)) &&
        Array.isArray(t.decision?.matches) &&
        Array.isArray(t.decision.lines) &&
        Array.isArray(t.decision.events),
    )
  )
    throw new Error('The session contains an incomplete turn record.')
  const report = evaluate(
    record.turns,
    record.startedAt,
    record.endedAt,
    record.length === 'quick' ? quickScope(patientCase) : undefined,
    patientCase,
  )
  process.stdout.write(
    JSON.stringify(
      { sessionId: record.id, profile: record.profile, report },
      null,
      2,
    ) + '\n',
  )
}
try {
  main()
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Unable to evaluate the session.',
  )
  process.exitCode = 1
}
