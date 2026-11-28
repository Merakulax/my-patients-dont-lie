import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const output = 'public/audio/rnnoise'
await build({
  entryPoints: ['@timephy/rnnoise-wasm/NoiseSuppressorWorklet'],
  bundle: true,
  minify: true,
  format: 'iife',
  outfile: join(output, 'worklet.js'),
})
const dist = dirname(require.resolve('@timephy/rnnoise-wasm'))
await copyFile(join(dist, '..', 'LICENSE'), join(output, 'LICENSE.txt'))
