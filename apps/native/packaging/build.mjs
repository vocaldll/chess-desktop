import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

const native = resolve(import.meta.dirname, '..')
const version = readFileSync(join(native, 'Cargo.toml'), 'utf8').match(/^version = "(.+)"$/m)[1]
const output = join(native, 'target', 'packages')
mkdirSync(output, { recursive: true })

const platform = await import(process.platform === 'win32' ? './windows.mjs' : './linux.mjs')
const artifact = await platform.build({ native, output, version })

// Electron installs and this app both update from these files, so they keep electron-updater's format.
const file = basename(artifact)
const sha512 = createHash('sha512').update(readFileSync(artifact)).digest('base64')
writeFileSync(
  join(output, platform.feed),
  `version: ${version}
files:
  - url: ${file}
    sha512: ${sha512}
    size: ${statSync(artifact).size}
path: ${file}
sha512: ${sha512}
releaseDate: '${new Date().toISOString()}'
`,
)
console.log(artifact)
