import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'electron-vite'

const tokens = resolve(__dirname, '../../packages/tokens/src')
const packageVersion = (
  JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string }
).version
const sentryRelease = `chess-desktop@${packageVersion}`
const uploadSourceMaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
)

const buildSourceMaps = uploadSourceMaps || process.env.SENTRY_BUILD_CHECK === '1'

function sourceMapPlugins() {
  if (!buildSourceMaps) {
    return []
  }

  return sentryVitePlugin({
    authToken: process.env.SENTRY_AUTH_TOKEN,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    telemetry: false,
    // The Node SDK also reads this placeholder as an object property, which breaks replacement.
    injectModuleVersions: false,
    release: {
      name: sentryRelease,
      create: uploadSourceMaps,
      finalize: uploadSourceMaps,
      setCommits: uploadSourceMaps ? { auto: true, ignoreMissing: true } : undefined,
    },
    sourcemaps: {
      upload: uploadSourceMaps,
      delete: true,
    },
  })
}

const nodeExternals = [
  'electron',
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
]

export default defineConfig({
  main: {
    resolve: {
      alias: { '@chess-desktop/tokens': tokens },
    },
    plugins: sourceMapPlugins(),
    build: {
      sourcemap: buildSourceMaps ? 'hidden' : false,
      rollupOptions: {
        input: resolve(__dirname, 'src/main/index.ts'),
        external: nodeExternals,
        output: { format: 'cjs', entryFileNames: '[name].js' },
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          webview: resolve(__dirname, 'src/preload/webview.ts'),
        },
        external: nodeExternals,
        output: { format: 'cjs', entryFileNames: '[name].js' },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: {
      alias: {
        '@chess-desktop/tokens': tokens,
        $lib: resolve(__dirname, 'src/renderer/lib'),
        $shared: resolve(__dirname, 'src/shared'),
      },
    },
    plugins: [
      svelte({ configFile: resolve(__dirname, 'svelte.config.mjs') }),
      ...sourceMapPlugins(),
    ],
    build: {
      sourcemap: buildSourceMaps ? 'hidden' : false,
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html'),
      },
    },
  },
})
