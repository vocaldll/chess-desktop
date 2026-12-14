import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  contact,
  downloadLinuxArm64,
  downloadLinuxX64,
  downloadWindows,
  issues,
  latestRelease,
  releases,
  repository,
  site,
} from './site'

describe('public site links', () => {
  it('derives repository and contact links from the site identity', () => {
    expect(repository).toBe(`https://github.com/${site.owner}/${site.repo}`)
    expect(releases).toBe(`${repository}/releases`)
    expect(latestRelease).toBe(`${releases}/latest`)
    expect(issues).toBe(`${repository}/issues`)
    expect(contact).toBe(`contact@${site.domain}`)
  })

  it('keeps download URLs aligned with packaged artifact names', () => {
    const packaging = resolve(import.meta.dirname, '../../desktop/packaging')
    const windows = readFileSync(resolve(packaging, 'windows.mjs'), 'utf8')
    const linux = readFileSync(resolve(packaging, 'linux.mjs'), 'utf8')

    expect(windows).toContain("'Chess-Desktop-Setup.exe'")
    expect(linux).toContain(`\`Chess-Desktop-${'$'}{name}.AppImage\``)
    expect(linux).toMatch(/name: 'x86_64'[\s\S]*name: 'arm64'/)
    expect(downloadWindows).toBe(`${latestRelease}/download/Chess-Desktop-Setup.exe`)
    expect(downloadLinuxX64).toBe(`${latestRelease}/download/Chess-Desktop-x86_64.AppImage`)
    expect(downloadLinuxArm64).toBe(`${latestRelease}/download/Chess-Desktop-arm64.AppImage`)
  })
})
