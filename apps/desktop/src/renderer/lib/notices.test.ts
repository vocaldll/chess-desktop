import { beforeEach, describe, expect, it } from 'vitest'
import { notices } from './notices.svelte'
import { settings } from './settings.svelte'

const notice = {
  source: 'mute' as const,
  icon: 'sound-off' as const,
  title: 'Sound off',
  keys: ['Ctrl+M'],
  action: 'unmute',
}

describe('notice store', () => {
  beforeEach(() => {
    settings.current.shortcutMessages = true
    notices.current = null
  })

  it('keeps reviews and app feedback visible when shortcut messages are disabled', () => {
    settings.current.shortcutMessages = false
    notices.show(notice)
    expect(notices.current).toBeNull()
    notices.show({ ...notice, source: 'review', title: 'Review failed' })
    expect(notices.current?.title).toBe('Review failed')
    notices.report('error', "Couldn't open the link")
    expect(notices.current?.title).toBe("Couldn't open the link")
  })

  it('copies shown notices and clears only the matching source', () => {
    notices.show(notice)

    expect(notices.current).toEqual(notice)
    expect(notices.current).not.toBe(notice)

    notices.clear('fullscreen')
    expect(notices.current).toEqual(notice)

    notices.clear('mute')
    expect(notices.current).toBeNull()
  })
})
