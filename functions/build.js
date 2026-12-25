// Bundles src/core.mjs and src/preview.mjs — and the app's pure
// src/lib/*Logic.js modules they import — into lib/*.cjs, which results.js and
// linkPreview.js require. The app code
// lives outside functions/, which is all `firebase deploy` uploads, so the
// bundle has to exist before deploy (firebase.json runs this as the functions
// predeploy step) and before the emulator loads the functions.
//
//   npm --prefix functions run build
const path = require('node:path')
const { buildSync } = require('esbuild')

buildSync({
  entryPoints: [path.join(__dirname, 'src/core.mjs'), path.join(__dirname, 'src/preview.mjs')],
  outdir: path.join(__dirname, 'lib'),
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // Readable output: this is server code, and stack traces should point at
  // recognisable function names.
  minify: false,
  legalComments: 'none',
  logLevel: 'warning',
})
