import { caseChoices } from '@/components/start/case-catalog'
import { Room } from './room'

export const dynamic = 'force-dynamic'

export default function Page() {
  return <Room cases={caseChoices()} />
}
