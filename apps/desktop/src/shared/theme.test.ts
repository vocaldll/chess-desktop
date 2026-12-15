import { describe, expect, it } from 'vitest'
import { slateTheme, themeVariables } from './theme'

describe('theme variables', () => {
  it('names each token as a CSS variable by group', () => {
    const variables = themeVariables(slateTheme)

    expect(variables).toMatchObject({
      '--cd-background': '#141619',
      '--cd-surface-raised': '#1a1b1f',
      '--cd-shadow-popover': slateTheme.shadows.popover,
      '--cd-radius-pill': '999px',
      '--cd-space-4': '16px',
      '--cd-font-sans': slateTheme.fonts.sans,
      '--cd-font-size-2xl': '19px',
      '--cd-font-weight-semibold': '600',
      '--cd-transition': '120ms ease',
    })
  })

  it('defines every token exactly once', () => {
    const groups = Object.entries(slateTheme).filter(([key]) => key !== 'colorScheme')
    const tokenCount = groups.reduce((count, [, group]) => count + Object.keys(group).length, 0)

    expect(Object.keys(themeVariables(slateTheme))).toHaveLength(tokenCount)
  })
})
