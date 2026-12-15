import { describe, expect, it } from 'vitest'
import { coerceSiteVolume, DEFAULT_VOLUME, isSiteVolume, isVolumePercent } from './volume'

describe('volume validation', () => {
  it.each([0, 1, 50, 99, 100])('accepts %d percent', (value) => {
    expect(isVolumePercent(value)).toBe(true)
  })

  it.each([-1, 101, 0.5, Number.NaN, Number.POSITIVE_INFINITY, '50', null])(
    'rejects %j',
    (value) => {
      expect(isVolumePercent(value)).toBe(false)
    },
  )
})

describe('site volume', () => {
  it('requires a valid volume for every site', () => {
    expect(isSiteVolume({ chesscom: 0, lichess: 100 })).toBe(true)
    expect(isSiteVolume({ chesscom: 40 })).toBe(false)
    expect(isSiteVolume({ chesscom: 40, lichess: 101 })).toBe(false)
    expect(isSiteVolume(40)).toBe(false)
    expect(isSiteVolume(null)).toBe(false)
  })

  it('defaults an invalid site without touching the other', () => {
    expect(coerceSiteVolume({ chesscom: 40, lichess: 101 })).toEqual({
      chesscom: 40,
      lichess: DEFAULT_VOLUME,
    })
  })

  it.each([0, 35])('carries a previously shared volume of %d over to both sites', (value) => {
    expect(coerceSiteVolume(value)).toEqual({ chesscom: value, lichess: value })
  })

  it.each([null, undefined, [], '50', -1])('returns defaults for %j', (value) => {
    expect(coerceSiteVolume(value)).toEqual({ chesscom: DEFAULT_VOLUME, lichess: DEFAULT_VOLUME })
  })
})
