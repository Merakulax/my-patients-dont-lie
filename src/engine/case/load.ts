import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import {
  reservedTopics,
  validateCase,
  type CaseFile,
  type Fact,
  type Rule,
} from './validate'

export type { CaseFile, Fact, Rule }
type Cues = {
  direct: RegExp
  specific?: RegExp
  exclude?: RegExp
  excludeUnless?: RegExp
}
// A case file plus the lookups the engine needs on every turn.
export type PatientCase = CaseFile & {
  byId: Map<string, Fact>
  // Topic name to fact id.
  topics: Map<string, string>
  // Every name the classifier may use, in the order the tool schema lists them.
  topicNames: string[]
  patterns: Map<string, Cues>
  // How a student confirms who the patient is.
  identityCue: RegExp
  cueSubjects: { cue: string; words: RegExp }[]
  ruleFact: (rule: Rule) => Fact | undefined
  pronouns: { subject: string; possessive: string }
  firstName: string
}

export class CaseError extends Error {}
export const defaultCaseId = () => process.env.DEFAULT_CASE_ID || 'gp-001'
export const casesDirectory = () =>
  process.env.CASES_DIR || path.join(process.cwd(), 'cases')

export function compileCase(file: CaseFile): PatientCase {
  const optional = (source?: string) =>
    source === undefined ? undefined : new RegExp(source)
  return {
    ...file,
    byId: new Map(file.facts.map((f) => [f.id, f])),
    topics: new Map(file.facts.map((f) => [f.topic, f.id])),
    topicNames: [...file.facts.map((f) => f.topic), ...reservedTopics],
    patterns: new Map(
      file.facts.map((f) => [
        f.id,
        {
          direct: new RegExp(f.cues.direct),
          specific: optional(f.cues.specific),
          exclude: optional(f.cues.exclude),
          excludeUnless: optional(f.cues.exclude_unless),
        },
      ]),
    ),
    identityCue: new RegExp(
      [
        'your (?:full )?name|confirm.*name|who am i speaking|what (?:can|should|may|do) i call you',
        file.persona.address_cue,
      ]
        .filter(Boolean)
        .join('|'),
    ),
    cueSubjects: (file.persona.cue_subjects ?? []).map((subject) => ({
      cue: subject.cue,
      words: new RegExp(`\\b(?:${subject.words})\\b`),
    })),
    ruleFact: (rule) => file.facts.find((f) => f.rule === rule),
    pronouns:
      file.demographics.sex === 'female'
        ? { subject: 'she', possessive: 'her' }
        : { subject: 'he', possessive: 'his' },
    firstName: file.demographics.name.split(' ')[0],
  }
}

const loaded = new Map<string, PatientCase>()
// Finds the case by its "case_id", whatever the file is called. The id never becomes a path.
export function findCase(caseId: string): PatientCase | undefined {
  const directory = casesDirectory()
  const key = directory + '\n' + caseId
  const known = loaded.get(key)
  if (known) return known
  let names: string[]
  try {
    names = readdirSync(directory)
      .filter((name) => name.endsWith('.json'))
      .sort()
  } catch {
    throw new CaseError(`The case folder "${directory}" could not be read.`)
  }
  for (const name of names) {
    let data: unknown
    try {
      data = JSON.parse(readFileSync(path.join(directory, name), 'utf8'))
    } catch {
      continue
    }
    if ((data as CaseFile | null)?.case_id !== caseId) continue
    const errors = validateCase(data)
    if (errors.length)
      throw new CaseError(
        `The case "${caseId}" in ${name} is not valid:\n- ${errors.join('\n- ')}`,
      )
    const compiled = compileCase(data as CaseFile)
    loaded.set(key, compiled)
    return compiled
  }
}

export function loadCase(caseId: string = defaultCaseId()): PatientCase {
  const patient = findCase(caseId)
  if (patient) return patient
  throw new CaseError(`There is no case "${caseId}" in "${casesDirectory()}".`)
}
