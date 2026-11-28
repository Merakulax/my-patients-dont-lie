import { caseLength } from '@/components/start/case-length'
import { Room } from './room'

export default function Page() {
  return <Room length={caseLength()} />
}
