import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const WEBVIEW2_BOOTSTRAPPER = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'

const native = resolve(import.meta.dirname, '..')
const releaseExe = (target) => join(native, 'target', target, 'release', 'chess-desktop.exe')
const { values } = parseArgs({
  options: {
    x64: { type: 'string', default: releaseExe('x86_64-pc-windows-msvc') },
    arm64: { type: 'string', default: releaseExe('aarch64-pc-windows-msvc') },
  },
})
const output = join(native, 'target', 'installer')
mkdirSync(output, { recursive: true })

for (const exe of [values.x64, values.arm64]) {
  if (!existsSync(exe)) {
    throw new Error(`Missing ${exe}. Build both Windows targets with cargo build --release first.`)
  }
}

const version = readFileSync(join(native, 'Cargo.toml'), 'utf8').match(/^version = "(.+)"$/m)[1]
const numericVersion = `${version.match(/^\d+\.\d+\.\d+/)[0]}.0`

const webview2 = join(output, 'MicrosoftEdgeWebview2Setup.exe')
if (!existsSync(webview2)) {
  const response = await fetch(WEBVIEW2_BOOTSTRAPPER)
  if (!response.ok) {
    throw new Error(`WebView2 bootstrapper download failed with ${response.status}`)
  }
  writeFileSync(webview2, Buffer.from(await response.arrayBuffer()))
}
// The installer runs this file, so only ship it with a valid Microsoft signature.
const signer = execFileSync(
  'powershell',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    "$s = Get-AuthenticodeSignature -LiteralPath $env:WEBVIEW2_SETUP; if ($s.Status -eq 'Valid') { $s.SignerCertificate.Subject }",
  ],
  { env: { ...process.env, WEBVIEW2_SETUP: webview2 }, encoding: 'utf8' },
)
if (!signer.includes('O=Microsoft Corporation')) {
  throw new Error(`${webview2} is not signed by Microsoft`)
}

const installer = join(output, 'Chess-Desktop-Setup.exe')
execFileSync(
  process.env.MAKENSIS ?? 'makensis',
  [
    '-V2',
    `-DVERSION=${version}`,
    `-DVERSION_NUMERIC=${numericVersion}`,
    `-DX64_EXE=${resolve(values.x64)}`,
    `-DARM64_EXE=${resolve(values.arm64)}`,
    `-DWEBVIEW2_SETUP=${webview2}`,
    `-DOUT_FILE=${installer}`,
    join(import.meta.dirname, 'installer.nsi'),
  ],
  { stdio: 'inherit' },
)
console.log(installer)
