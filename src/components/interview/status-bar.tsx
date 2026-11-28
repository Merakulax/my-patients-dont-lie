'use client'

import { Radio } from 'lucide-react'

export function StatusBar({ status }: { status: string }) {
  return (
    <footer>
      <span>
        <Radio size={15} /> {status}
      </span>
    </footer>
  )
}
