import { tick } from 'svelte'
import type { Account, AccountChoice, AccountList } from '$shared/accounts'
import { SITES, type SiteId } from '$shared/sites'
import { activeGame } from './active-game.svelte'
import { lichessReview } from './lichess-review.svelte'
import { notices } from './notices.svelte'
import { overlays } from './overlays.svelte'
import { settings } from './settings.svelte'

export type AccountPrompt = { siteId: SiteId } & (
  | { kind: 'add' }
  | { kind: 'rename' | 'remove'; account: Account }
)

class Accounts {
  prompt = $state<AccountPrompt | null>(null)
  removing = $state<string | null>(null)
  clearing = $state<SiteId | null>(null)

  async choose(choice: Exclude<AccountChoice, { action: 'manage' }>): Promise<void> {
    if (choice.action === 'switch') {
      await this.switchTo(choice.siteId, choice.accountId)
    } else if (!(await this.#blocked(choice.siteId))) {
      this.prompt = { kind: 'add', siteId: choice.siteId }
    }
  }

  async switchTo(siteId: SiteId, accountId: string): Promise<void> {
    if (settings.current.accounts[siteId].active !== accountId) {
      if (await this.#blocked(siteId)) return
      await this.#update(siteId, ({ list }) => ({ active: accountId, list }))
    }
    await activeGame.switchTo(siteId)
  }

  async add(siteId: SiteId, name: string): Promise<void> {
    if (await this.#blocked(siteId)) return
    const id = crypto.randomUUID()
    await this.#update(siteId, ({ list }) => ({ active: id, list: [...list, { id, name }] }))
    await activeGame.switchTo(siteId)
    overlays.dismiss()
  }

  async rename(siteId: SiteId, accountId: string, name: string): Promise<void> {
    await this.#update(siteId, ({ active, list }) => ({
      active,
      list: list.map((account) => (account.id === accountId ? { ...account, name } : account)),
    }))
  }

  async remove(siteId: SiteId, accountId: string): Promise<void> {
    const { active, list } = settings.current.accounts[siteId]
    const next = list.find(({ id }) => id !== accountId)
    if (!next || (active === accountId && (await this.#blocked(siteId)))) return

    this.removing = accountId
    try {
      if (active === accountId) {
        await this.#update(siteId, (accounts) => ({ ...accounts, active: next.id }))
        // An open page could save its data again, so it has to close first.
        await tick()
      }
      await window.api.webview.clearData(siteId, accountId)
      await this.#update(siteId, (accounts) => ({
        active: accounts.active === accountId ? next.id : accounts.active,
        list: accounts.list.filter(({ id }) => id !== accountId),
      }))
    } catch {
      notices.report('error', "Couldn't remove the account. Try again.")
    } finally {
      this.removing = null
    }
  }

  async clearData(siteId: SiteId): Promise<void> {
    this.clearing = siteId
    try {
      // Traces of the old data stay on disk until the next start, so each account gets a new id.
      const newIds = new Map(
        settings.current.accounts[siteId].list.map(({ id }) => [id, crypto.randomUUID() as string]),
      )
      // An open page could save its data again, so it has to close first.
      await tick()
      await window.api.webview.clearData(siteId)
      await this.#update(siteId, ({ active, list }) => ({
        active: newIds.get(active) ?? active,
        list: list.map(({ id, name }) => ({ id: newIds.get(id) ?? id, name })),
      }))
    } finally {
      this.clearing = null
    }
  }

  async #update(siteId: SiteId, change: (accounts: AccountList) => AccountList): Promise<void> {
    const accounts = $state.snapshot(settings.current.accounts)
    const changed = change(accounts[siteId])
    if (changed.active !== accounts[siteId].active) lichessReview.cancel()
    await settings.set('accounts', { ...accounts, [siteId]: changed })
  }

  async #blocked(siteId: SiteId): Promise<boolean> {
    const blockedBy = await window.api.webview.gameBlockingSwitch(siteId)
    if (blockedBy) notices.report('error', `Finish your ${SITES[blockedBy].name} game first`)
    return blockedBy !== null
  }
}

export const accounts = new Accounts()
