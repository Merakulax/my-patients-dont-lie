'use client'

import { useCallback, useEffect, useRef } from 'react'
import { Mic } from 'lucide-react'

export function HoldToSpeak({
  muted,
  onHold,
}: {
  muted: boolean
  onHold: (held: boolean) => void
}) {
  const button = useRef<HTMLButtonElement>(null)
  const held = useRef(new Set<string>())
  const press = useCallback(
    (source: string, down: boolean) => {
      const wasHeld = held.current.size > 0
      if (down) held.current.add(source)
      else held.current.delete(source)
      const isHeld = held.current.size > 0
      if (isHeld !== wasHeld) onHold(isHeld)
    },
    [onHold],
  )

  useEffect(() => {
    function release() {
      if (!held.current.size) return
      held.current.clear()
      onHold(false)
    }
    function keyDown(event: KeyboardEvent) {
      const onButton = event.target === button.current
      if (event.key !== ' ' && !(onButton && event.key === 'Enter')) return
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return
      if (
        !onButton &&
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, button, a[href], summary, dialog, [role="dialog"], [role="button"], [role="textbox"], [contenteditable]:not([contenteditable="false"])',
        )
      )
        return
      event.preventDefault()
      if (!event.repeat) press(event.key, true)
    }
    function keyUp(event: KeyboardEvent) {
      if (!held.current.has(event.key)) return
      event.preventDefault()
      press(event.key, false)
    }
    function focusChanged(event: FocusEvent) {
      if (event.target !== button.current) release()
    }
    function visibilityChanged() {
      if (document.hidden) release()
    }
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', release)
    window.addEventListener('pagehide', release)
    document.addEventListener('focusin', focusChanged)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', release)
      window.removeEventListener('pagehide', release)
      document.removeEventListener('focusin', focusChanged)
      document.removeEventListener('visibilitychange', visibilityChanged)
      release()
    }
  }, [onHold, press])

  return (
    <button
      ref={button}
      type="button"
      className="secondary hold-mic"
      aria-pressed={!muted}
      aria-keyshortcuts="Space"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        press('pointer', true)
      }}
      onPointerUp={() => press('pointer', false)}
      onPointerCancel={() => press('pointer', false)}
      onLostPointerCapture={() => press('pointer', false)}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Mic size={16} /> Hold to speak
    </button>
  )
}
