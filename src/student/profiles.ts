import { baseModel, type SkillId, type StudentModel } from './model'

export type Profile = {
  id: string
  name: string
  levels: Record<SkillId, number>
  // Sessions already played. 0 means "new student" to the recommendation.
  sessions: number
}

// Demo profiles for the debug drawer. They show tailoring without playing
// several sessions first. 'New student' follows baseModel(), which starts low
// so a decent interview moves most bars up.
export const PROFILES: Profile[] = [
  {
    id: 'new',
    name: 'New student',
    levels: baseModel().levels,
    sessions: 0,
  },
  {
    id: 'rushes',
    name: 'Knows the facts, rushes the patient',
    levels: {
      complaint: 62,
      red_flags: 55,
      background: 60,
      perspective: 30,
      rapport: 25,
      structure: 45,
    },
    sessions: 3,
  },
  {
    id: 'misses-warning-signs',
    name: 'Good listener, misses warning signs',
    levels: {
      complaint: 50,
      red_flags: 22,
      background: 45,
      perspective: 41,
      rapport: 62,
      structure: 50,
    },
    sessions: 3,
  },
]

export function profileModel(profile: Profile): StudentModel {
  return {
    ...baseModel(),
    levels: { ...profile.levels },
    sessions: profile.sessions,
  }
}
