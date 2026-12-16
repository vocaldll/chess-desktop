class Overlays {
  settings = $state(false)
  dialogs = $state<(() => void)[]>([])

  get open(): boolean {
    return this.settings || this.dialogs.length > 0
  }

  dismiss(): void {
    for (const cancel of [...this.dialogs].reverse()) {
      cancel()
    }
    this.settings = false
  }
}

export const overlays = new Overlays()

export function trapFocus(event: KeyboardEvent, container: HTMLElement): void {
  const focusable = container.querySelectorAll<HTMLElement>(
    'a[href], button:enabled:not([tabindex="-1"]), input:enabled',
  )
  const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1]
  const next = event.shiftKey ? focusable[focusable.length - 1] : focusable[0]
  const focused = document.activeElement

  if (focused === edge || focused === container || !container.contains(focused)) {
    event.preventDefault()
    next?.focus()
  }
}
