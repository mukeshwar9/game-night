// Lets plain Node load src/ modules, whose imports leave the extension off and
// use the `@/` alias, as Vite allows:
//   node --import ./scripts/src-imports.mjs <script.mjs>
// Only .js modules load this way; a module that reaches JSX or CSS needs Vitest.
import { registerHooks } from 'node:module'

const src = new URL('../src/', import.meta.url).href

registerHooks({
  resolve(specifier, context, next) {
    const request = specifier.startsWith('@/') ? src + specifier.slice(2) : specifier
    try {
      return next(request, context)
    } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || !/^(\.\.?\/|\/|file:)/.test(request)) throw error
      for (const ending of ['.js', '/index.js']) {
        try { return next(request + ending, context) } catch { /* the next spelling */ }
      }
      throw error
    }
  },
})
