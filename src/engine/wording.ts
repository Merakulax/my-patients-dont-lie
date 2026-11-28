// Expand compound disclosures whose original spoken line omitted part of the
// underlying fact. Each addition comes from the same authored checklist entry.
export const completeWording: Record<string, string> = {
  'hpi.onset': 'Since Tuesday, about four days ago.',
  'hpi.trigger_exertion':
    'Mostly on the stairs at the depot. Goes away within a few minutes if I stand still.',
  'hpi.course':
    "It's happening more often. Yesterday it came twice, to be fair.",
  'hpi.severity': 'A five out of ten? Six on a bad stair.',
  'rf.rest_pain':
    "Only when I'm moving, never at rest. Never longer than five minutes.",
  'neg.resp': 'No cough, no fever.',
  'pmh.hypertension':
    "My blood pressure's been a bit high for about eight years.",
  'meds.ramipril':
    'Ramipril, five milligrams. One a day is what I am supposed to take.',
  'meds.adherence': 'Alright, I forget them about half the days. Early shifts.',
  'soc.alcohol': 'Two or three beers at the weekend. Nothing mad.',
  'soc.lifestyle':
    'Fast food on shifts, mostly. I don’t do any regular exercise.',
  'ice.concern_job':
    "If it's the heart, they take my licence. How would I keep my job then? I'm 56.",
}
