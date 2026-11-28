import { baseModel, type SkillId, type StudentModel } from './model'

export type Profile = {
  id: string
  name: string
  levels: Record<SkillId, number>
}

// Demo profiles for the debug drawer. They show tailoring without playing
// several sessions first. 'weak-start' is for the live demo: low levels, so
// a decent interview moves most bars up.
export const PROFILES: Profile[] = [
  {
    id: 'new',
    name: 'New student',
    levels: {
      complaint: 50,
      red_flags: 50,
      background: 50,
      perspective: 50,
      rapport: 50,
      structure: 50,
    },
  },
  {
    id: 'rushes',
    name: 'Knows the facts, rushes the patient',
    levels: {
      complaint: 72,
      red_flags: 65,
      background: 70,
      perspective: 35,
      rapport: 30,
      structure: 55,
    },
  },
  {
    id: 'misses-red-flags',
    name: 'Good listener, misses red flags',
    levels: {
      complaint: 48,
      red_flags: 32,
      background: 55,
      perspective: 41,
      rapport: 62,
      structure: 58,
    },
  },
  {
    id: 'weak-start',
    name: 'Demo: weak start',
    levels: {
      complaint: 38,
      red_flags: 30,
      background: 36,
      perspective: 28,
      rapport: 34,
      structure: 32,
    },
  },
]

export function profileModel(profile: Profile): StudentModel {
  return { ...baseModel(), levels: { ...profile.levels } }
}
