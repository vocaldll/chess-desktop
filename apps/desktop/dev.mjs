import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { copyFileSync, rmSync, watch } from 'node:fs'
import { createInterface } from 'node:readline'

process.chdir(import.meta.dirname)

const watcher = new AbortController()
let app
let build
let pending = false
let timer

function schedule() {
  if (build) {
    pending = true
    return
  }
  clearTimeout(timer)
  timer = setTimeout(rebuild, 150)
}

async function rebuild() {
  build = spawn('cargo', ['build', '--message-format=json-render-diagnostics'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let executable
  createInterface({ input: build.stdout }).on('line', (line) => {
    const message = JSON.parse(line)
    if (message.reason === 'compiler-artifact' && message.target.name === 'chess-desktop') {
      executable = message.executable
    }
  })

  const [code] = await once(build, 'close')
  if (watcher.signal.aborted) return
  if (code !== 0 || !executable) {
    console.error('Build failed. Waiting for changes…')
  } else if (!pending) {
    if (app) {
      const closed = once(app, 'close')
      app.kill()
      await closed
      if (watcher.signal.aborted) return
    }
    // Windows locks a running executable, so leave Cargo's output available for the next build.
    const binary = process.platform === 'win32' ? `${executable}.${process.pid}.exe` : executable
    if (binary !== executable) copyFileSync(executable, binary)
    console.log('Starting Chess Desktop. Watching for changes…')
    app = spawn(binary, { stdio: 'inherit', env: { ...process.env, CHESS_DESKTOP_WATCH: '1' } })
    app.once('close', (exitCode) => {
      app = undefined
      if (binary !== executable) rmSync(binary, { force: true })
      if (exitCode === 75 && !watcher.signal.aborted && !build) schedule()
    })
  }
  build = undefined
  if (pending) {
    pending = false
    schedule()
  }
}

watch('src', { recursive: true, signal: watcher.signal }, schedule)
watch('.', { signal: watcher.signal }, (_, file) => {
  if (file === 'Cargo.toml' || file === 'Cargo.lock') schedule()
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    watcher.abort()
    clearTimeout(timer)
    build?.kill()
    app?.kill()
  })
}
await rebuild()
