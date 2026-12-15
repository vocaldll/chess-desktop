import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const placeholder = '<div id="root"></div>'

const { renderPages } = await import(pathToFileURL('.prerender/entry-server.js').href)

for (const [page, markup] of Object.entries(renderPages())) {
  const target = `dist/${page}`
  const html = readFileSync(target, 'utf8')

  if (!html.includes(placeholder)) {
    throw new Error(`Could not find ${placeholder} in ${target}`)
  }

  writeFileSync(target, html.replace(placeholder, `<div id="root">${markup}</div>`), 'utf8')
  console.log(`prerendered ${markup.length} chars into ${target}`)
}

rmSync('.prerender', { recursive: true, force: true })
