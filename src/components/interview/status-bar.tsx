'use client'

import { Activity, Radio } from 'lucide-react'

export function StatusBar({ status }: { status: string }) {
  return (
    <footer>
      <span>
        <Radio size={15} /> {status}
      </span>
      <span>
        <Activity size={14} /> Clinical skills practice
      </span>
    </footer>
  )
}
