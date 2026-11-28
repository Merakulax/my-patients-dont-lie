import { baseModel, type SkillId, type StudentModel } from './model'

export type Profile = {
  id: string
  name: string
  levels: Record<SkillId, number>
}

// Demo profiles for the debug drawer. They show tailoring without playing
// several sessions first. 'New student' follows baseModel(), which starts low
// so a decent interview moves most bars up.
export const PROFILES: Profile[] = [
  {
    id: 'new',
    name: 'New student',
    levels: baseModel().levels,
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
]

export function profileModel(profile: Profile): StudentModel {
  return { ...baseModel(), levels: { ...profile.levels } }
}
