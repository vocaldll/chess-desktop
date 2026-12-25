import { afterEach, expect, it, vi } from 'vitest'
import { scanInstaller } from './installer-scan'

afterEach(() => vi.unstubAllGlobals())

it('does not hold up the update when the installer cannot start', async () => {
  vi.stubGlobal('process', { ...process, platform: 'win32' })
  await expect(scanInstaller('missing-installer.exe')).resolves.toBeUndefined()
})
