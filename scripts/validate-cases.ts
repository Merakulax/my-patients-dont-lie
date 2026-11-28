import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { casesDirectory } from '../src/engine/case/load'
import { validateCase } from '../src/engine/case/validate'

// Checks every file in cases/ and exits with an error when one cannot be used.
const directory = casesDirectory()
const names = readdirSync(directory).filter((name) => name.endsWith('.json'))
const ids = new Map<string, string>()
let failed = names.length === 0
if (failed) console.error(`No case files found in ${directory}.`)
for (const name of names.sort()) {
  let errors: string[]
  try {
    const data = JSON.parse(readFileSync(path.join(directory, name), 'utf8'))
    errors = validateCase(data)
    const id = data?.case_id
    if (typeof id === 'string') {
      if (ids.has(id))
        errors.push(`The case id "${id}" is already used by ${ids.get(id)}.`)
      else ids.set(id, name)
    }
  } catch (error) {
    errors = ['The file is not valid JSON: ' + (error as Error).message]
  }
  if (errors.length) {
    failed = true
    console.error(`${name}: ${errors.length} problem(s)`)
    for (const message of errors) console.error('  - ' + message)
  } else console.log(`${name}: ok`)
}
process.exit(failed ? 1 : 0)
