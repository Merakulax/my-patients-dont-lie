import { findCase, loadCase } from '../../engine/case/load'
import { findingTarget } from '../../shared/par'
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
    const length = (
      seconds: number,
      facts: typeof patient.facts,
      quick = false,
    ) => {
      const visit = {
        minutes: Math.round(seconds / 60),
        findings: facts.length,
      }
      const critical = facts.filter(
        (f) => f.clinical_weight === 3 || f.red_flag,
      ).length
      return { ...visit, target: findingTarget({ ...visit, critical, quick }) }
    }
    const quickIds = new Set(patient.quick?.fact_ids)
    return [
      {
        ...choice,
        length: length(patient.time_budget_s, patient.facts),
        ...(patient.quick && {
          quick: length(
            patient.quick.time_budget_s,
            patient.facts.filter((f) => quickIds.has(f.id)),
            true,
          ),
        }),
      },
    ]
  })
}
