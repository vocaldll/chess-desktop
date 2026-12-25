import { Worker } from 'node:worker_threads'

const START_INSTALLER = `
const { spawn } = require('node:child_process')
const { workerData } = require('node:worker_threads')
spawn(workerData, ['--scan-only'], { stdio: 'ignore' }).on('error', () => {}).unref()
`

// Starting an installer blocks the calling thread for seconds until antivirus software has scanned it.
// Later starts are immediate, so the first one runs in a worker and exits without installing.
export function scanInstaller(path: string): Promise<void> {
  if (process.platform !== 'win32') return Promise.resolve()

  return new Promise((resolve) => {
    new Worker(START_INSTALLER, { eval: true, workerData: path })
      .on('error', () => resolve())
      .on('exit', () => resolve())
  })
}
