import { describe, expect, it } from 'vitest'
import {
  type AccountList,
  accountPartition,
  activePartition,
  coerceSiteAccounts,
  isSiteAccounts,
} from './accounts'

const main = { id: 'main', name: 'Main' }
const alt = { id: '3f2a9c1e-0b7d-4c55-9a41-6d1f0e8b2c77', name: 'Speedrun' }

function withChesscom(chesscom: unknown) {
  return { chesscom, lichess: { active: 'main', list: [main] } }
}

describe('site accounts', () => {
  it('keeps existing sign-ins as the first account', () => {
    const accounts = coerceSiteAccounts(undefined)

    expect(activePartition(accounts, 'chesscom')).toBe('persist:chess')
    expect(activePartition(accounts, 'lichess')).toBe('persist:lichess')
    expect(isSiteAccounts(accounts)).toBe(true)
  })

  it('gives every other account storage of its own', () => {
    const partitions = [
      accountPartition('chesscom', 'main'),
      accountPartition('chesscom', alt.id),
      accountPartition('lichess', 'main'),
      accountPartition('lichess', alt.id),
    ]

    expect(new Set(partitions).size).toBe(4)
    expect(accountPartition('chesscom', alt.id)).toBe(`persist:chess-${alt.id}`)
  })

  it.each<[string, unknown]>([
    ['no accounts', { active: 'main', list: [] }],
    ['an unknown current account', { active: 'other', list: [main] }],
    ['a repeated id', { active: 'main', list: [main, main] }],
    ['an id that leaves the folder', { active: '../x', list: [{ id: '../x', name: 'X' }] }],
    ['an id that differs only by case', { active: 'Main', list: [{ id: 'Main', name: 'X' }] }],
    ['a blank name', { active: 'main', list: [{ id: 'main', name: ' ' }] }],
    ['a long name', { active: 'main', list: [{ id: 'main', name: 'x'.repeat(33) }] }],
    ['a missing list', null],
  ])('rejects %s', (_case, chesscom) => {
    expect(isSiteAccounts(withChesscom(chesscom))).toBe(false)
  })

  it('keeps the valid accounts from damaged settings', () => {
    const damaged = { active: 'gone', list: [{ id: '../x', name: 'X' }, alt, null, alt] }
    const expected: AccountList = { active: alt.id, list: [alt] }

    expect(coerceSiteAccounts(withChesscom(damaged)).chesscom).toEqual(expected)
  })
})
