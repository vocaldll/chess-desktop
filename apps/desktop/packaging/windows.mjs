import { execFileSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const WEBVIEW2_BOOTSTRAPPER = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'
const NSIS_DEFAULT = 'C:\\Program Files (x86)\\NSIS\\makensis.exe'

export const feed = 'latest.yml'

export async function build({ app, output, version }) {
  const [x64, arm64] = ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc'].map((target) => {
    execFileSync('cargo', ['build', '--release', '--locked', '--target', target], {
      cwd: app,
      stdio: 'inherit',
    })
    return join(app, 'target', target, 'release', 'chess-desktop.exe')
  })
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
    // Windows PowerShell cannot load its security module from PowerShell 7's module path.
    {
      env: { ...process.env, PSModulePath: undefined, WEBVIEW2_SETUP: webview2 },
      encoding: 'utf8',
    },
  )
  if (!signer.includes('O=Microsoft Corporation')) {
    throw new Error(`${webview2} is not signed by Microsoft`)
  }

  const installer = join(output, 'Chess-Desktop-Setup.exe')
  execFileSync(
    process.env.MAKENSIS ?? (existsSync(NSIS_DEFAULT) ? NSIS_DEFAULT : 'makensis'),
    [
      '-V2',
      `-DVERSION=${version}`,
      `-DVERSION_NUMERIC=${numericVersion}`,
      `-DX64_EXE=${x64}`,
      `-DARM64_EXE=${arm64}`,
      `-DWEBVIEW2_SETUP=${webview2}`,
      `-DOUT_FILE=${installer}`,
      join(import.meta.dirname, 'installer.nsi'),
    ],
    { stdio: 'inherit' },
  )
  return installer
}
