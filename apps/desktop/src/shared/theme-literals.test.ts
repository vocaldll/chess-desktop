import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE_ROOT = join(import.meta.dirname, '..')
const ALLOWED_FILES = new Set([
  'shared/theme.ts',
  // Chess.com's logo keeps its brand colors in every theme.
  'renderer/lib/marks/ChessComMark.svelte',
  // The preview uses Discord's own colors in every theme.
  'renderer/lib/DiscordPreview.svelte',
])
const COLOR_LITERALS = [
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i,
  /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i,
  /\b(?:color|background(?:-color)?|fill|stroke|border(?:-[a-z]+)*|outline(?:-color)?|(?:box|text)-shadow)\s*:[^;]*\b(?:white|black|gr[ae]y|silver|red|green|blue|yellow|orange|purple)\b/i,
]

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(?:ts|svelte|css|html)$/.test(entry.name) && !entry.name.endsWith('.test.ts')
      ? [path]
      : []
  })
}

describe('theme', () => {
  it('keeps color values out of source files other than the theme', () => {
    const literals = sourceFiles(SOURCE_ROOT).flatMap((path) => {
      const file = relative(SOURCE_ROOT, path).replaceAll('\\', '/')
      if (ALLOWED_FILES.has(file)) return []

      return readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((line, index) =>
          COLOR_LITERALS.some((pattern) => pattern.test(line)) ? [`${file}:${index + 1}`] : [],
        )
    })

    expect(literals).toEqual([])
  })
})
