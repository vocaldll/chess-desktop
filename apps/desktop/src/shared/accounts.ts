import { SITE_ORDER, SITES, type SiteId } from './sites'

export interface Account {
  id: string
  name: string
}

export interface AccountList {
  active: string
  list: Account[]
}

export type SiteAccounts = Record<SiteId, AccountList>

export type AccountChoice = { siteId: SiteId } & (
  | { action: 'switch'; accountId: string }
  | { action: 'add' }
  | { action: 'manage' }
)

export const MAX_ACCOUNT_NAME = 32

const FIRST_ACCOUNT: Account = { id: 'main', name: 'Main' }

// Ids become folder names on disk, where some systems ignore case.
const ACCOUNT_ID = /^[a-z0-9-]{1,36}$/

function isAccount(value: unknown): value is Account {
  if (typeof value !== 'object' || value === null) return false
  const { id, name } = value as Record<string, unknown>
  return (
    typeof id === 'string' &&
    ACCOUNT_ID.test(id) &&
    typeof name === 'string' &&
    name === name.trim() &&
    name.length > 0 &&
    name.length <= MAX_ACCOUNT_NAME
  )
}

function isAccountList(value: unknown): value is AccountList {
  if (typeof value !== 'object' || value === null) return false
  const { active, list } = value as Record<string, unknown>
  return (
    Array.isArray(list) &&
    list.every(isAccount) &&
    new Set(list.map(({ id }) => id)).size === list.length &&
    list.some(({ id }) => id === active)
  )
}

export function isSiteAccounts(value: unknown): value is SiteAccounts {
  if (typeof value !== 'object' || value === null) return false
  const source = value as Record<string, unknown>
  return SITE_ORDER.every((site) => isAccountList(source[site]))
}

function coerceAccountList(raw: unknown): AccountList {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const list: Account[] = []

  for (const account of Array.isArray(source.list) ? source.list : []) {
    if (isAccount(account) && !list.some(({ id }) => id === account.id)) {
      list.push({ id: account.id, name: account.name })
    }
  }

  if (!list.length) list.push({ ...FIRST_ACCOUNT })
  const active = list.find(({ id }) => id === source.active) ?? list[0]
  return { active: active.id, list }
}

export function coerceSiteAccounts(raw: unknown): SiteAccounts {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  return {
    chesscom: coerceAccountList(source.chesscom),
    lichess: coerceAccountList(source.lichess),
  }
}

// The first account keeps the partition from before accounts existed, so nobody is signed out.
export function accountPartition(site: SiteId, accountId: string): string {
  const { partition } = SITES[site]
  return accountId === FIRST_ACCOUNT.id ? partition : `${partition}-${accountId}`
}

export function isAccountPartition(value: unknown): value is string {
  if (typeof value !== 'string') return false
  return SITE_ORDER.some((site) => {
    const { partition } = SITES[site]
    return (
      value === partition ||
      (value.startsWith(`${partition}-`) && ACCOUNT_ID.test(value.slice(partition.length + 1)))
    )
  })
}

export function activePartition(accounts: SiteAccounts, site: SiteId): string {
  return accountPartition(site, accounts[site].active)
}
