import type { Emotion } from '../../shared/session'

export type CaseLength = { minutes: number; findings: number }
export type CaseChoice = (typeof CASES)[number] & { length: CaseLength }

// Students see a face and a conversational manner before learning the history.
export const CASES = [
  {
    caseId: 'gp-001',
    manner: 'Matter of fact',
    note: 'Answers what you ask',
    portraitDir: '/patient',
  },
  {
    caseId: 'gp-002',
    manner: 'Starts with a story',
    note: 'Recalls the little details',
    portraitDir: '/patient/02',
  },
  {
    caseId: 'gp-003',
    manner: 'Chooses words carefully',
    note: 'Makes fine distinctions',
    portraitDir: '/patient/03',
  },
  {
    caseId: 'gp-004',
    manner: 'Keeps a timeline',
    note: 'Brings notes from home',
    portraitDir: '/patient/04',
  },
]

export function casePortrait(caseId: string | undefined, emotion: Emotion) {
  const dir = CASES.find((c) => c.caseId === caseId)?.portraitDir ?? '/patient'
  return `${dir}/${emotion}.webp`
}

export function lengthLine({ minutes, findings }: CaseLength) {
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} · ${findings} findings to uncover`
}
