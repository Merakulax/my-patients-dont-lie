import { findCase, loadCase } from '../../engine/case/load'
import { CASES, type CaseChoice } from './cases'

// Only public choices and their lengths may cross the server/client boundary.
export function caseChoices(): CaseChoice[] {
  const preferred = loadCase()
  const first = CASES.find((c) => c.caseId === preferred.case_id) ?? {
    caseId: preferred.case_id,
    portraitDir: '/patient',
  }
  const ordered = [first, ...CASES.filter((c) => c.caseId !== first.caseId)]
  return ordered.flatMap((choice) => {
    const patient = findCase(choice.caseId)
    // A custom case directory may contain only its own configured case.
    if (!patient) return []
    return [
      {
        ...choice,
        length: {
          minutes: Math.round(patient.time_budget_s / 60),
          findings: patient.facts.length,
        },
        ...(patient.quick && {
          quick: {
            minutes: Math.round(patient.quick.time_budget_s / 60),
            findings: patient.quick.fact_ids.length,
          },
        }),
      },
    ]
  })
}
