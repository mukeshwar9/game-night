import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { splitByIsolation } from './scripts/test-isolation.mjs'

// Vitest starts a new process for every test file and loads the game modules
// again in each, over a third of the suite's CPU time. Locally, the files that
// leave nothing behind share a process per worker, which holds more memory in
// return. CI still gives every file its own, so a test that only passes after
// another one fails there.
const { shared, own } = process.env.CI ? {} : splitByIsolation(fileURLToPath(new URL('.', import.meta.url)))
const projects = shared && [
  { extends: true, test: { name: 'shared', isolate: false, exclude: own } },
  { extends: true, test: { name: 'own-process', exclude: shared } },
]

// Unit tests only: pure logic under src/. Mirrors vite.config.js's alias and
// JSX handling (games.js pulls in .jsx components) but deliberately leaves out
// the PWA plugin, which has nothing to do with tests. Rules tests
// (vitest.rules.config.js) and Playwright specs (playwright.config.js) live
// under tests/ and need running emulators, so they are excluded here.
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [react()],
  test: {
    projects,
    include: ['src/**/*.test.{js,jsx}'],
    exclude: ['node_modules/**', 'dist/**', 'tests/**'],
    // Some search-heavy suites (e.g. chompLogic's solver) exceed the 5 s
    // default when the machine is busy running the full suite in parallel.
    testTimeout: 15000,
    // Vitest's own default, one worker per thread but one, holds 1.3 GB and
    // every core of an 8-thread computer, so whatever else runs there slows
    // down or fails on time. CI keeps it; --maxWorkers overrides both.
    maxWorkers: process.env.CI ? undefined : Math.max(2, Math.floor(availableParallelism() / 4)),
  },
})
