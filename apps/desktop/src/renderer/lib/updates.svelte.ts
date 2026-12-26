import type { AppUpdateCheckResult, AppUpdateInfo, ReleaseNotes } from '$shared/ipc-channels'
import { notices } from './notices.svelte'

class UpdateStore {
  info = $state<AppUpdateInfo | null>(null)
  infoFailed = $state(false)
  checkResult = $state<AppUpdateCheckResult | null>(null)
  checking = $state(false)
  downloadedVersion = $state<string | null>(null)
  installing = $state(false)
  notes = $state<ReleaseNotes | null>(null)
  loadingNotes = $state(false)
  notesRequested = $state(false)
  simulating = $state(false)
  private simulation?: ReturnType<typeof setTimeout>

  constructor() {
    window.api.updates.onAvailable((version) => {
      this.checkResult = { status: 'available', version }
    })

    window.api.updates.onFailed(() => {
      if (this.checkResult?.status === 'downloading') {
        notices.report('error', "Couldn't download the update")
      }
      this.checking = false
      this.checkResult = { status: 'error' }
    })

    window.api.updates.onDownloaded((version) => {
      this.downloadedVersion = version
      this.checkResult = null
    })

    window.api.updates.onInstallFailed(() => {
      this.installing = false
      notices.report('error', "Couldn't install the update")
    })

    void this.loadInfo().then(() => {
      if (this.info?.development === false) void this.showNewNotes()
    })
  }

  async loadInfo(): Promise<void> {
    this.infoFailed = false

    try {
      const info = await window.api.updates.getInfo()
      this.info = info
      if (info.pendingUpdate) this.checkResult = info.pendingUpdate
      if (info.downloadedVersion) {
        this.downloadedVersion = info.downloadedVersion
      }
    } catch {
      this.infoFailed = true
    }
  }

  private async showNewNotes(): Promise<void> {
    const notes = await window.api.updates.notes(false).catch(() => null)
    if (notes) this.notes = notes
  }

  async reopenNotes(): Promise<void> {
    this.loadingNotes = true
    try {
      const notes = await window.api.updates.notes(true)
      if (notes) {
        this.notes = notes
        this.notesRequested = true
      } else {
        notices.report('error', 'This version has no release notes')
      }
    } catch {
      notices.report('error', "Couldn't load the release notes")
    } finally {
      this.loadingNotes = false
    }
  }

  closeNotes(): void {
    this.notes = null
    this.notesRequested = false
  }

  simulate(enabled: boolean): void {
    if (!this.info?.development) return
    clearTimeout(this.simulation)
    this.simulating = enabled
    this.downloadedVersion = null
    this.checkResult = null
    if (!enabled) return
    const [major, minor] = this.info.version.split('.')
    const version = `${major}.${Number(minor) + 1}.0`
    this.checkResult = { status: 'available', version }
  }

  download(): void {
    if (this.checkResult?.status !== 'available' || this.downloadedVersion) return
    const { version } = this.checkResult
    this.checkResult = { status: 'downloading', version }

    if (!this.simulating) {
      window.api.updates.download()
      return
    }

    this.simulation = setTimeout(() => {
      this.downloadedVersion = version
      this.checkResult = null
    }, 3000)
  }

  async check(): Promise<void> {
    if (this.checking || !this.info?.canCheck || this.downloadedVersion) {
      return
    }

    this.checking = true
    this.checkResult = null

    try {
      this.checkResult = await window.api.updates.check()
    } catch {
      this.checkResult = { status: 'error' }
    } finally {
      this.checking = false
    }

    if (this.checkResult?.status === 'error') {
      notices.report('error', "Couldn't check for updates")
    }
  }

  async install(): Promise<void> {
    if (!this.downloadedVersion || this.installing) {
      return
    }

    this.installing = true
    const accepted = await window.api.updates.install().catch(() => false)
    if (accepted && !this.simulating) return

    this.installing = false
    if (accepted) this.simulate(false)
  }
}

export const updates = new UpdateStore()
