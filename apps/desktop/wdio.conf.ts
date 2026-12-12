import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

interface DesktopPackage {
  devDependencies: {
    electron: string
  }
}

const desktopPackage = JSON.parse(
  readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8'),
) as DesktopPackage
// The Electron service looks for the binary in this package's node_modules/.bin, which the hoisted
// workspace layout does not create, so the binary and entry point are passed explicitly.
const electronBinary = createRequire(import.meta.url)('electron') as string
const userDataDirectory = mkdtempSync(join(tmpdir(), 'chess-desktop-e2e-'))
const appArgs = [
  `--app=${resolve(import.meta.dirname, 'out/main/index.js')}`,
  `--user-data-dir=${userDataDirectory}`,
]
const chromedriverBinary = process.env.ELECTRON_CHROMEDRIVER_PATH

if (process.platform === 'linux') {
  appArgs.push('--no-sandbox')
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: ['./test/e2e/**/*.e2e.ts'],
  maxInstances: 1,
  capabilities: [
    {
      browserName: 'electron',
      browserVersion: desktopPackage.devDependencies.electron,
      ...(chromedriverBinary
        ? {
            'wdio:chromedriverOptions': {
              binary: chromedriverBinary,
            },
          }
        : {}),
    },
  ],
  services: [
    [
      'electron',
      {
        appBinaryPath: electronBinary,
        appArgs,
      },
    ],
  ],
  framework: 'mocha',
  reporters: ['spec'],
  logLevel: 'warn',
  displayServerEnabled: true,
  displayServer: 'xvfb',
  waitforTimeout: 10_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 1,
  mochaOpts: {
    ui: 'bdd',
    timeout: 30_000,
  },
  afterSession: () => {
    rmSync(userDataDirectory, { recursive: true, force: true })
  },
}
