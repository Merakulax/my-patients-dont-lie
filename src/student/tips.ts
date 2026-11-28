import type { SkillId } from './model'

// Technique only. No tip names a patient, a diagnosis or a symptom.
export const TIPS: Record<SkillId, [string, string]> = {
  complaint: [
    'Ask one open question first, then let the patient finish before you narrow down.',
    'Work through when it began, what makes it better or worse, and how it feels.',
  ],
  red_flags: [
    'Before you close, ask about the signs that would make this urgent.',
    'Ask each warning sign as its own short question so a "no" is clear.',
  ],
  background: [
    'Cover past illnesses, medicines and allergies before you finish.',
    'Ask about family, work and habits. They often explain the rest.',
  ],
  perspective: [
    'Ask what the patient thinks is going on, and what worries them most.',
    'Ask what they hope you can do today. It shapes your plan.',
  ],
  rapport: [
    'Start with your name and role, and use plain words.',
    'When the patient shows a feeling, name it before you ask the next question.',
  ],
  structure: [
    'Go from open questions to focused ones, then summarise before you close.',
    'Keep a mental list of what you asked so you do not repeat yourself.',
  ],
}

// One tip per focus skill of the lesson, in focus order.
export function tipsFor(lesson: { focus: SkillId[] }) {
  return lesson.focus.map((skill) => ({ skill, tip: TIPS[skill][0] }))
}
