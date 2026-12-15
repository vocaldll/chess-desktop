import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineProject } from 'vitest/config'

export default defineProject({
  root: import.meta.dirname,
  resolve: {
    conditions: ['browser'],
    alias: {
      $lib: resolve(import.meta.dirname, 'src/renderer/lib'),
      $shared: resolve(import.meta.dirname, 'src/shared'),
    },
  },
  plugins: [svelte({ configFile: resolve(import.meta.dirname, 'svelte.config.mjs') })],
  test: {
    name: 'desktop-renderer',
    clearMocks: false,
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['src/renderer/**/*.test.ts'],
  },
})
