import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

const APPIMAGETOOL = 'https://github.com/AppImage/appimagetool/releases/download/1.9.1'
const RUNTIME = 'https://github.com/AppImage/type2-runtime/releases/download/20251108'
const LINUXDEPLOY =
  'https://github.com/linuxdeploy/linuxdeploy/releases/download/1-alpha-20251107-1'
const GTK_PLUGIN =
  'https://raw.githubusercontent.com/linuxdeploy/linuxdeploy-plugin-gtk/7a3fbc31a9e5075073ff8790f26effbac5f84453/linuxdeploy-plugin-gtk.sh'
const GSTREAMER_PLUGIN =
  'https://raw.githubusercontent.com/tauri-apps/tauri/f5702eddfb05dd99207091e3e2ff562f322f93d7/crates/tauri-bundler/src/bundle/linux/appimage/linuxdeploy-plugin-gstreamer.sh'
const ARCHITECTURES = {
  x64: {
    machine: 'x86_64',
    name: 'x86_64',
    feed: 'latest-linux.yml',
    linuxdeploy: 'c20cd71e3a4e3b80c3483cef793cda3f4e990aca14014d23c544ca3ce1270b4d',
    appimagetool: 'ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0',
    runtime: '2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d',
  },
  arm64: {
    machine: 'aarch64',
    name: 'arm64',
    feed: 'latest-linux-arm64.yml',
    linuxdeploy: '620095110d693282b8ebeb244a95b5e911cf8f65f76c88b4b47d16ae6346fcff',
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

async function bundleRuntime(app, output, appDir) {
  const { machine } = architecture
  const linuxdeploy = await download(
    `${LINUXDEPLOY}/linuxdeploy-${machine}.AppImage`,
    join(output, `linuxdeploy-${machine}.AppImage`),
    architecture.linuxdeploy,
  )
  await download(
    GTK_PLUGIN,
    join(output, 'linuxdeploy-plugin-gtk.sh'),
    'b0f4cbc684a0103a9651f0955b635eaea0096b3a66c0f5a2c2aa337960375171',
  )
  await download(
    GSTREAMER_PLUGIN,
    join(output, 'linuxdeploy-plugin-gstreamer.sh'),
    '2a15ce9da8de6e20159e1ab27861a7a5ef8758c81a6278ba4ab30cefa1d74c9f',
  )

  const lib = join(appDir, 'usr', 'lib')
  const systemLib = execFileSync('pkg-config', ['--variable=libdir', 'webkit2gtk-4.1'], {
    encoding: 'utf8',
  }).trim()
  const helpers = join(systemLib, 'webkit2gtk-4.1')
  const bundledHelpers = join(appDir, helpers)
  mkdirSync(join(bundledHelpers, 'injected-bundle'), { recursive: true })
  for (const file of [
    'WebKitNetworkProcess',
    'WebKitWebProcess',
    'WebKitGPUProcess',
    'injected-bundle/libwebkit2gtkinjectedbundle.so',
  ]) {
    if (file === 'WebKitGPUProcess' && !existsSync(join(helpers, file))) continue
    copyFileSync(join(helpers, file), join(bundledHelpers, file))
  }
  const gio = join(lib, 'gio', 'modules')
  mkdirSync(gio, { recursive: true })
  copyFileSync(join(systemLib, 'gio/modules/libgiognutls.so'), join(gio, 'libgiognutls.so'))
  const icon = join(output, 'chess-desktop.png')
  copyFileSync(join(app, 'resources', 'icon.png'), icon)
  execFileSync(
    linuxdeploy,
    [
      '--appimage-extract-and-run',
      '--appdir',
      appDir,
      '--executable',
      join(app, 'target', 'release', 'chess-desktop'),
      '--desktop-file',
      join(import.meta.dirname, 'chess-desktop.desktop'),
      '--icon-file',
      icon,
      '--deploy-deps-only',
      bundledHelpers,
      '--deploy-deps-only',
      gio,
      '--plugin',
      'gtk',
      '--plugin',
      'gstreamer',
    ],
    {
      cwd: output,
      env: {
        ...process.env,
        PATH: `${output}:${process.env.PATH}`,
        DEPLOY_GTK_VERSION: '3',
        APPIMAGE_EXTRACT_AND_RUN: '1',
      },
      stdio: 'inherit',
    },
  )

  relocateWebKit(lib, helpers)
  const launcher = join(appDir, 'AppRun')
  rmSync(launcher)
  copyFileSync(join(import.meta.dirname, 'AppRun'), launcher)
  chmodSync(launcher, 0o755)
}

// Release WebKit ignores WEBKIT_EXEC_PATH. Keep the ELF string length and resolve from AppRun's usr directory.
function relocateWebKit(lib, helpers) {
  const webkit = realpathSync(join(lib, 'libwebkit2gtk-4.1.so.0'))
  if (dirname(webkit) !== realpathSync(lib)) {
    throw new Error(`WebKit resolves outside the AppDir: ${webkit}`)
  }
  const bytes = readFileSync(webkit)
  let offset = bytes.indexOf(helpers)
  if (!helpers.startsWith('/usr/') || offset < 0) {
    throw new Error(`Cannot relocate WebKit helpers at ${helpers}`)
  }
  while (offset >= 0) {
    bytes.write('././', offset)
    offset = bytes.indexOf(helpers, offset + helpers.length)
  }
  writeFileSync(webkit, bytes)
}

export async function build({ app, output }) {
  const { machine, name } = architecture
  // Building between downloads blocks the event loop while GitHub closes pooled keep-alive sockets.
  execFileSync('cargo', ['build', '--release', '--locked'], { cwd: app, stdio: 'inherit' })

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

  const appDir = join(output, 'AppDir')
  rmSync(appDir, { recursive: true, force: true })
  await bundleRuntime(app, output, appDir)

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
  console.log(`AppImage size: ${(statSync(appImage).size / 1024 ** 2).toFixed(1)} MiB`)
  return appImage
}
