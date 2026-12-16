import { resolve } from 'node:path'
import { defineProject } from 'vitest/config'

export default defineProject({
  root: resolve(import.meta.dirname),
  test: {
    name: 'web',
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
