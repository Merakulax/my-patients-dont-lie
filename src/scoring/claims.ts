// These parts share one case objective's weight. They can be elicited on separate turns.
const parts: Record<string, string[]> = {
  'id.name_age': ['His name is Thomas Berger.', 'His age is 56.'],
  'cc.chest_tightness': [
    'Chest discomfort or tightness.',
    'It is in the center of his chest.',
  ],
  'hpi.trigger_exertion': [
    'Physical exertion brings the symptom on.',
    'Stopping or resting relieves it within minutes.',
  ],
  'rf.rest_pain': [
    'There is no chest pain at rest.',
    'No episode has lasted longer than five minutes.',
  ],
  'rf.syncope': ['No fainting.', 'No palpitations or racing heartbeat.'],
  'neg.resp': ['No cough.', 'No fever.'],
  'pmh.hypertension': [
    'He has high blood pressure.',
    'It was first noted about eight years ago.',
  ],
  'meds.ramipril': [
    'He takes ramipril.',
    'The dose is five milligrams.',
    'The prescribed schedule is once daily.',
  ],
  'allergy.penicillin': [
    'He is allergic to penicillin.',
    'The reaction was a rash as a child.',
  ],
  'fam.father_mi': [
    'His father had a heart attack.',
    'His father was 58 when this happened.',
    'His father died.',
  ],
  'soc.smoking': [
    'He smokes twenty cigarettes per day, or one standard pack per day.',
    'He has smoked for about thirty years.',
  ],
  'soc.alcohol': ['He drinks two or three beers.', 'He drinks at weekends.'],
  'soc.lifestyle': [
    'He eats fast food on shifts.',
    'He does no regular exercise.',
  ],
  'soc.occupation': ['He drives a bus for work.', 'He works early shifts.'],
  'soc.living': ['He is married or has a wife.', 'He lives with his wife.'],
  'ice.concern_job': [
    'He fears losing his driving licence.',
    'He fears losing his job or livelihood.',
  ],
}

export function claimParts(id: string, truth: string): string[] {
  return parts[id] ?? [truth]
}
export type SupportedPart = { id: string; part: number; quote: string }
export type SpeechAudit = {
  status: 'pending' | 'verified' | 'unavailable'
  model: string
  supported: SupportedPart[]
  deviations: string[]
}
