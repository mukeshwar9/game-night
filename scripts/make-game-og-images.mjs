#!/usr/bin/env node
// Renders the chat-preview picture of every game, public/og/<type>.jpg
// (1200×630), and src/lib/previewGames.json, the names and seat counts the
// preview pages use (src/lib/linkPreviewLogic.js). Run after adding or
// renaming a game, or changing its cover art (the POP POSTER drawings):
//
//   npm run art:og

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const OUT = `${root}public/og`
const WIDTH = 1200
const HEIGHT = 630

const vite = await createServer({ root, configFile: `${root}vite.config.js`, server: { middlewareMode: true, hmr: false }, appType: 'custom' })
const { GAME_TYPES, PARTY_LOBBY } = await vite.ssrLoadModule('/src/lib/games.js')
const { previewGameOf } = await vite.ssrLoadModule('/src/lib/previewGameTable.js')
const { posterTypeFor } = await vite.ssrLoadModule('/src/components/gameArtPoster/posterTypes.js')
const { renderPoster } = await vite.ssrLoadModule('/src/components/gameArtPoster/renderPoster.js')
const posterCss = readFileSync(`${root}src/components/gameArtPoster/poster.css`, 'utf8')
const entries = [...GAME_TYPES, PARTY_LOBBY]

const css = readFileSync(`${root}src/index.css`, 'utf8')
const block = css.match(/\[data-theme="matcha"\]\s*\{([^}]*)\}/)[1]
const token = (name) => `rgb(${block.match(new RegExp(`--c-${name}:\\s*(\\d+\\s+\\d+\\s+\\d+)`))[1].trim().split(/\s+/).join(',')})`
const dataUrl = (file, mime) => `data:${mime};base64,${readFileSync(file).toString('base64')}`
const font = dataUrl(`${root}public/fonts/press-start-2p-latin.woff2`, 'font/woff2')

// The default look first, then CUT PAPER for a game POP POSTER leaves out. A
// variant without its own cover uses its parent's, as do the aliases in
// GameArt.jsx; a game with no cover at all shows its catalogue icon.
const ALIAS = { chainreaction4: 'chainreaction', pairs4: 'pairs', arrowsparty: 'arrows' }
function coverOf(game) {
  const types = [game.type, ALIAS[game.type], game.variantOf].filter(Boolean)
  const poster = types.map(posterTypeFor).find(Boolean)
  // Paused, so a moving part rests where its loop starts.
  if (poster) return `<style>${posterCss} .gm { animation-play-state: paused !important; }</style><svg class="art poster-art" viewBox="0 0 160 160">${renderPoster(poster, 'og')}</svg>`
  for (const type of types) {
    const file = `${root}public/game-art/cutpaper/${type}.webp`
    if (existsSync(file)) return `<img class="art" src="${dataUrl(file, 'image/webp')}">`
  }
  const svg = renderToStaticMarkup(createElement(game.Icon))
  // This page has no Tailwind, and an undefined paint class leaves its shape invisible.
  const paint = [...svg.matchAll(/(fill|stroke)-retro-([\w-]+)/g)]
    .map(([name, property, colour]) => `.${name}{${property}:${token(colour)}}`)
  return `<div class="art icon"><style>${paint.join('')}</style>${svg}</div>`
}

const page = (game) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: 'Press Start 2P'; src: url(${font}) format('woff2'); }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: ${WIDTH}px; height: ${HEIGHT}px; background: ${token('bg')}; font-family: 'Press Start 2P', monospace; overflow: hidden; }
.frame { position: absolute; inset: 28px; border: 6px solid ${token('structure')}; background: ${token('surface')};
  box-shadow: 10px 10px 0 ${token('border')}; display: flex; align-items: center; gap: 60px; padding: 0 60px; }
.art { width: 430px; height: 430px; flex: none; border: 6px solid ${token('structure')}; border-radius: 28px; }
.icon { display: flex; align-items: center; justify-content: center; background: ${token('card')}; color: ${token('cta')}; }
.icon svg { width: 260px; height: 260px; }
.copy { flex: 1; min-width: 0; }
.kicker { font-size: 22px; color: ${token('dim')}; letter-spacing: 3px; margin-bottom: 40px; }
h1 { line-height: 1.35; color: ${token('cta')}; font-weight: 400; }
</style></head><body><div class="frame">${coverOf(game)}
<div class="copy"><div class="kicker">GAME NIGHT</div><h1></h1></div></div></body></html>`

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
try {
  const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 })
  for (const game of entries) {
    await tab.setContent(page(game), { waitUntil: 'load' })
    await tab.evaluate(async (label) => {
      const h1 = document.querySelector('h1')
      h1.textContent = label
      await document.fonts.ready
      // Largest size at which no word of the name is wider than its column.
      for (let size = 64; size >= 24; size -= 4) {
        h1.style.fontSize = `${size}px`
        if (h1.scrollWidth <= h1.clientWidth && h1.clientHeight <= 320) break
      }
    }, game.label)
    await tab.screenshot({ path: `${OUT}/${game.type}.jpg`, type: 'jpeg', quality: 82 })
  }
} finally {
  await browser.close()
  await vite.close()
}
const table = Object.fromEntries(entries.map(g => [g.type, previewGameOf(g)]))
writeFileSync(`${root}src/lib/previewGames.json`, `${JSON.stringify(table, null, 1)}\n`)
console.log(`wrote ${entries.length} pictures to public/og and src/lib/previewGames.json`)
process.exit(0)
