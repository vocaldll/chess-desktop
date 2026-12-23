import type { Attachment } from 'svelte/attachments'
import type { SiteId } from '$shared/sites'
import { settings } from './settings.svelte'

export type AnchorId = 'switcher' | 'address' | 'volume' | 'settings' | 'controlStrip'

export interface OnboardingStep {
  id: string
  anchor?: AnchorId
  title: string
  body: string
}

export const STEPS: readonly OnboardingStep[] = [
  {
    id: 'welcome',
    title: 'Where do you play?',
    body: 'Choose where to start. Next time, Chess Desktop opens the site you used last.',
  },
  {
    id: 'switcher',
    anchor: 'switcher',
    title: 'Switch sites anytime',
    body: 'Use the pawn and knight to switch between sites. Each site keeps you signed in and remembers your last page.',
  },
  {
    id: 'address',
    anchor: 'address',
    title: 'Jump straight to a page',
    body: 'Type a path like /puzzles and press Enter. Click Home to return to the start page.',
  },
  {
    id: 'volume',
    anchor: 'volume',
    title: 'Control the sound',
    body: 'Each site keeps its own volume, and muting silences both. The rest of your computer is not affected.',
  },
  {
    id: 'settings',
    anchor: 'settings',
    title: 'Make it yours',
    body: 'App preferences and the full keyboard shortcut list live behind the gear.',
  },
]

class Onboarding {
  active = $state(false)
  replaying = $state(false)
  previewSite = $state<SiteId | null>(null)
  errorReporting = $state(false)
  index = $state(0)
  anchors = $state<Partial<Record<AnchorId, HTMLElement>>>({})

  get displayedSite(): SiteId {
    return this.previewSite ?? settings.current.activeSite
  }

  get step(): OnboardingStep {
    return STEPS[this.index]
  }

  get isLast(): boolean {
    return this.index === STEPS.length - 1
  }

  get pickingSite(): boolean {
    return this.active && !this.step.anchor
  }

  start(replaying = false): void {
    this.replaying = replaying
    this.errorReporting = settings.current.anonymousErrorReporting
    this.index = 0
    this.active = true
  }

  back(): void {
    if (this.index > 0) this.index -= 1
  }

  next(): void {
    if (this.isLast) {
      this.finish()
      return
    }

    this.index += 1
  }

  finish(): void {
    this.active = false
    if (!this.replaying) void settings.set('onboardingCompleted', true)
    this.previewSite = null
    this.replaying = false
  }
}

export const onboarding = new Onboarding()

export function anchor(id: AnchorId): Attachment<HTMLElement> {
  return (node) => {
    onboarding.anchors[id] = node

    return () => {
      delete onboarding.anchors[id]
    }
  }
}
