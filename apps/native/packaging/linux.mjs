import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const APPIMAGETOOL = 'https://github.com/AppImage/appimagetool/releases/download/1.9.1'
const RUNTIME = 'https://github.com/AppImage/type2-runtime/releases/download/20251108'
const ARCHITECTURES = {
  x64: {
    machine: 'x86_64',
    name: 'x86_64',
    feed: 'latest-linux.yml',
    appimagetool: 'ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0',
    runtime: '2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d',
  },
  arm64: {
    machine: 'aarch64',
    name: 'arm64',
    feed: 'latest-linux-arm64.yml',
    appimagetool: 'f0837e7448a0c1e4e650a93bb3e85802546e60654ef287576f46c71c126a9158',
    runtime: '00cbdfcf917cc6c0ff6d3347d59e0ca1f7f45a6df1a428a0d6d8a78664d87444',
  },
}

const architecture = ARCHITECTURES[process.arch]
if (!architecture) {
  throw new Error(`AppImages are not built for ${process.arch}`)
}

export const feed = architecture.feed

async function download(url, path, sha256) {
  if (!existsSync(path)) {
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`${url} download failed with ${response.status}`)
    }
    writeFileSync(path, Buffer.from(await response.arrayBuffer()))
  }
  const actual = createHash('sha256').update(readFileSync(path)).digest('hex')
  if (actual !== sha256) {
    rmSync(path)
    throw new Error(`${path} has SHA-256 ${actual}, expected ${sha256}`)
  }
  chmodSync(path, 0o755)
  return path
}

export async function build({ native, output }) {
  const { machine, name } = architecture
  const appimagetool = await download(
    `${APPIMAGETOOL}/appimagetool-${machine}.AppImage`,
    join(output, `appimagetool-${machine}.AppImage`),
    architecture.appimagetool,
  )
  const runtime = await download(
    `${RUNTIME}/runtime-${machine}`,
    join(output, `runtime-${machine}`),
    architecture.runtime,
  )

  execFileSync('cargo', ['build', '--release', '--locked'], { cwd: native, stdio: 'inherit' })

  const appDir = join(output, 'AppDir')
  rmSync(appDir, { recursive: true, force: true })
  mkdirSync(join(appDir, 'usr', 'bin'), { recursive: true })
  copyFileSync(
    join(native, 'target', 'release', 'chess-desktop'),
    join(appDir, 'usr', 'bin', 'chess-desktop'),
  )
  copyFileSync(
    join(import.meta.dirname, 'chess-desktop.desktop'),
    join(appDir, 'chess-desktop.desktop'),
  )
  copyFileSync(join(native, 'resources', 'icon.png'), join(appDir, 'chess-desktop.png'))
  symlinkSync('usr/bin/chess-desktop', join(appDir, 'AppRun'))
  symlinkSync('chess-desktop.png', join(appDir, '.DirIcon'))

  const appImage = join(output, `Chess-Desktop-${name}.AppImage`)
  // CI runners lack FUSE, so appimagetool extracts itself instead of mounting.
  execFileSync(
    appimagetool,
    ['--appimage-extract-and-run', '--runtime-file', runtime, appDir, appImage],
    {
      cwd: output,
      env: { ...process.env, ARCH: machine },
      stdio: 'inherit',
    },
  )
  return appImage
}
