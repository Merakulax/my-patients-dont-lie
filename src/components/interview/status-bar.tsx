'use client'

import { Keyboard, Radio } from 'lucide-react'

export function StatusBar({
  status,
  voice = true,
}: {
  status: string
  voice?: boolean
}) {
  return (
    <footer>
      <span>
        {voice ? <Radio size={15} /> : <Keyboard size={15} />} {status}
      </span>
    </footer>
  )
}
