'use client'
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import type { DebugProps } from './debug-drawer'

const Drawer = dynamic(() => import('./debug-drawer'), { ssr: false })

// The drawer code is only fetched when the URL asks for it.
export function DebugMount(props: DebugProps) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    setOn(new URLSearchParams(location.search).get('debug') === '1')
  }, [])
  return on ? <Drawer {...props} /> : null
}
