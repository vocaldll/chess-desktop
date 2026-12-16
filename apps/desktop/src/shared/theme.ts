export interface ThemeColors {
  background: string
  backdropTop: string
  backdropBottom: string
  surface: string
  surfaceRaised: string
  surfaceHover: string
  field: string
  control: string
  controlHover: string
  controlActive: string
  controlText: string
  border: string
  borderStrong: string
  divider: string
  text: string
  textMuted: string
  textSubtle: string
  accent: string
  accentContrast: string
  accentSoft: string
  focusRing: string
  brand: string
  brandHover: string
  switch: string
  track: string
  danger: string
  dangerContrast: string
  scrim: string
  spotlight: string
  placeholder: string
  arrowLabel: string
  arrowLabelOutline: string
}

export interface Theme {
  colorScheme: 'dark' | 'light'
  colors: ThemeColors
  shadows: { popover: string; modal: string }
  radii: { xs: string; sm: string; md: string; lg: string; xl: string; pill: string }
  space: { 1: string; 2: string; 3: string; 4: string; 5: string; 6: string }
  fonts: { sans: string; mono: string }
  fontSizes: {
    '2xs': string
    xs: string
    sm: string
    md: string
    base: string
    lg: string
    xl: string
    '2xl': string
    '3xl': string
  }
  fontWeights: { regular: string; medium: string; semibold: string; bold: string }
  motion: { transition: string }
}

export const slateTheme: Theme = {
  colorScheme: 'dark',
  colors: {
    background: '#141619',
    backdropTop: '#141619',
    backdropBottom: '#060607',
    surface: '#111215',
    surfaceRaised: '#1a1b1f',
    surfaceHover: '#23252a',
    field: '#222429',
    control: '#25272c',
    controlHover: '#2e3036',
    controlActive: '#202226',
    controlText: '#fafafa',
    border: '#2c2e33',
    borderStrong: '#34363c',
    divider: '#45484f',
    text: '#e6e6e6',
    textMuted: '#aaa',
    textSubtle: '#92959c',
    accent: '#e6e6e6',
    accentContrast: '#111111',
    accentSoft: 'rgba(255, 255, 255, 0.09)',
    focusRing: '#7a7e87',
    brand: '#a6d57f',
    brandHover: '#85b860',
    switch: '#639f40',
    track: '#444',
    danger: '#c42b1c',
    dangerContrast: '#fff',
    scrim: 'rgb(0 0 0 / 48%)',
    spotlight: 'rgba(0, 0, 0, 0.62)',
    placeholder: 'rgba(128, 128, 128, 0.25)',
    arrowLabel: '#fff',
    arrowLabelOutline: '#000',
  },
  shadows: {
    popover: '0 8px 24px rgba(0, 0, 0, 0.5)',
    modal: '0 24px 64px rgba(0, 0, 0, 0.7)',
  },
  radii: { xs: '3px', sm: '4px', md: '6px', lg: '8px', xl: '12px', pill: '999px' },
  space: { 1: '4px', 2: '8px', 3: '12px', 4: '16px', 5: '24px', 6: '32px' },
  fonts: {
    sans: '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif',
    mono: '"Cascadia Mono", Consolas, "SF Mono", ui-monospace, monospace',
  },
  fontSizes: {
    '2xs': '9px',
    xs: '11px',
    sm: '12px',
    md: '13px',
    base: '14px',
    lg: '15px',
    xl: '18px',
    '2xl': '19px',
    '3xl': '22px',
  },
  fontWeights: { regular: '400', medium: '500', semibold: '600', bold: '700' },
  motion: { transition: '120ms ease' },
}

const VARIABLE_PREFIXES = {
  colors: '',
  shadows: 'shadow-',
  radii: 'radius-',
  space: 'space-',
  fonts: 'font-',
  fontSizes: 'font-size-',
  fontWeights: 'font-weight-',
  motion: '',
} as const satisfies Record<Exclude<keyof Theme, 'colorScheme'>, string>

export type ThemeVariable = `--cd-${string}`

export function themeVariables(theme: Theme): Record<ThemeVariable, string> {
  const variables: Record<ThemeVariable, string> = {}

  for (const [group, prefix] of Object.entries(VARIABLE_PREFIXES) as [
    keyof typeof VARIABLE_PREFIXES,
    string,
  ][]) {
    for (const [name, value] of Object.entries(theme[group])) {
      const kebab = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
      variables[`--cd-${prefix}${kebab}`] = value
    }
  }

  return variables
}
