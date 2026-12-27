import { readFileSync, renameSync } from 'node:fs'
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { isAccountPartition } from '../shared/accounts'
import { coerceSettings, defaultSettings, type SettingKey, type Settings } from '../shared/settings'
import { showNotice } from './notices'

export interface WindowBounds {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized: boolean
}

interface PersistedState {
  lastVersion?: string
  settings: Settings
  window: WindowBounds
  removedPartitions: string[]
}

export const minimumWindowSize = { width: 1024, height: 720 }

const defaultWindowBounds: WindowBounds = {
  width: 1280,
  height: 820,
  isMaximized: false,
}

const WRITE_DELAY = 500

let cached: PersistedState | null = null
let dirty = false
let saveFailed = false
let writeTimer: NodeJS.Timeout | null = null
let flushPromise: Promise<void> | null = null

function statePath(): string {
  return join(app.getPath('userData'), 'state.json')
}

function backupPath(): string {
  return `${statePath()}.bak`
}

function coerceWindowBounds(raw: unknown): WindowBounds {
  if (typeof raw !== 'object' || raw === null) {
    return { ...defaultWindowBounds }
  }

  const source = raw as Record<string, unknown>
  const numberOr = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback

  return {
    width: Math.max(minimumWindowSize.width, numberOr(source.width, defaultWindowBounds.width)),
    height: Math.max(minimumWindowSize.height, numberOr(source.height, defaultWindowBounds.height)),
    x: typeof source.x === 'number' && Number.isFinite(source.x) ? source.x : undefined,
    y: typeof source.y === 'number' && Number.isFinite(source.y) ? source.y : undefined,
    isMaximized: source.isMaximized === true,
  }
}

function parseState(contents: string): PersistedState {
  const raw = JSON.parse(contents) as Record<string, unknown>
  return {
    lastVersion: typeof raw.lastVersion === 'string' ? raw.lastVersion : undefined,
    settings: coerceSettings(raw.settings),
    window: coerceWindowBounds(raw.window),
    removedPartitions: Array.isArray(raw.removedPartitions)
      ? raw.removedPartitions.filter(isAccountPartition)
      : [],
  }
}

function readStateFile(path: string): PersistedState | null {
  let contents: string
  try {
    contents = readFileSync(path, 'utf8')
  } catch {
    return null
  }

  try {
    return parseState(contents)
  } catch {
    setAside(path)
    return null
  }
}

// The next save would otherwise copy the damaged file over the backup.
function setAside(path: string): void {
  try {
    renameSync(path, `${path}.corrupt`)
  } catch (error) {
    console.error('Failed to set aside a damaged state file:', error)
  }
}

function read(): PersistedState {
  cached ??= readStateFile(statePath()) ??
    readStateFile(backupPath()) ?? {
      settings: { ...defaultSettings },
      window: { ...defaultWindowBounds },
      removedPartitions: [],
    }
  return cached
}

async function backUp(): Promise<void> {
  try {
    await copyFile(statePath(), backupPath())
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Failed to back up state:', error)
    }
  }
}

async function write(state: string): Promise<void> {
  const target = statePath()
  const temp = `${target}.tmp`

  await mkdir(dirname(target), { recursive: true })
  // Without a flush, a power cut can leave the renamed file empty.
  await writeFile(temp, state, { encoding: 'utf8', flush: true })
  await backUp()
  await rename(temp, target)
}

function scheduleWrite(): void {
  dirty = true

  if (writeTimer) {
    clearTimeout(writeTimer)
  }

  writeTimer = setTimeout(() => {
    writeTimer = null
    void flushState().catch((error) => {
      console.error('Failed to persist state:', error)
      if (!saveFailed) showNotice('error', "Couldn't save your settings")
      saveFailed = true
    })
  }, WRITE_DELAY)
  writeTimer.unref()
}

async function performFlush(): Promise<void> {
  do {
    if (dirty) {
      dirty = false
      const serialized = JSON.stringify(read(), null, 2)

      try {
        await write(serialized)
        saveFailed = false
      } catch (error) {
        dirty = true
        throw error
      }
    }
  } while (dirty)
}

export function flushState(): Promise<void> {
  if (writeTimer) {
    clearTimeout(writeTimer)
    writeTimer = null
  }

  if (!flushPromise) {
    flushPromise = performFlush().finally(() => {
      flushPromise = null
    })
  }

  return flushPromise
}

export function lastVersion(): string | undefined {
  return read().lastVersion
}

export function recordVersion(version: string): void {
  read().lastVersion = version
  scheduleWrite()
}

export function getSettings(): Settings {
  return { ...read().settings }
}

export function setSetting<K extends SettingKey>(key: K, value: Settings[K]): Settings {
  const state = read()
  state.settings[key] = value
  state.settings.activeSite = state.settings.singleSite ?? state.settings.activeSite
  scheduleWrite()
  return { ...state.settings }
}

export function getRemovedPartitions(): string[] {
  return [...read().removedPartitions]
}

export function setRemovedPartitions(partitions: string[]): void {
  read().removedPartitions = [...new Set(partitions)]
  scheduleWrite()
}

export function getWindowBounds(): WindowBounds {
  return { ...read().window }
}

export function setWindowBounds(bounds: WindowBounds): void {
  const state = read()
  state.window = bounds
  scheduleWrite()
}
