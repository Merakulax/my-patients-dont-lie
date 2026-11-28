export type CaseChoice = {
  caseId: string
  manner: string
  note: string
  portrait: string
}

// What the start screen may say about a patient: a manner and one line.
// Never a name, a diagnosis or a symptom.
export const CASES: CaseChoice[] = [
  {
    caseId: 'cardio-001-berger',
    manner: 'Matter of fact',
    note: 'Answers what you ask',
    portrait: '/patient/neutral.webp',
  },
]

export type CaseLength = { minutes: number; findings: number }

export function lengthLine({ minutes, findings }: CaseLength) {
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} · ${findings} findings to uncover`
}
