// SPDX-License-Identifier: AGPL-3.0-only
// Standalone build. No application aliases, environment or HTML plugins.
import { build } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('.', import.meta.url))
export async function compilePlayer() {
  const result = await build({
    root, configFile: false, envFile: false, publicDir: false, logLevel: 'error',
    esbuild: { legalComments: 'inline' },
    plugins: [{
      name: 'offscreen-images',
      transform(code, id) {
        if (!id.endsWith('/banana-live2d-player/dist/index.js')) return
        // Worker has no DOM. Keep the alpha contour calculations intact.
        const convert = (before, after) => {
          if (code.split(before).length !== 2) throw Error('Check player adapter: ' + before)
          code = code.replace(before, after)
        }
        convert('c.ownerDocument.defaultView?.devicePixelRatio || window.devicePixelRatio', 'c.devicePixelRatio')
        convert('!w || !h || typeof document === "undefined"', '!w || !h')
        convert('document.createElement("canvas")', 'new OffscreenCanvas(w, h)')
        return code
      }
    }],
    build: {
      write: false, target: 'es2022', rollupOptions: {
        input: resolve(root, 'worker.js'),
        output: {
          format: 'es', entryFileNames: 'portrait-[hash].js', chunkFileNames: 'portrait-[name]-[hash].js',
          banner: '/*! AGPL-3.0-only · banana-live2d-player 0.18.0 and LangCore Studio contributors. Modified for OffscreenCanvas on 2026-12-30 and cursor tracking on 2027-01-01 (Beijing time). No warranty. See accompanying player source. */',
          onlyExplicitManualChunks: true,
          manualChunks(id) {
            if (id.includes('/banana-live2d-player/dist/')) return id.endsWith('/index.js') ? 'renderer' : 'defaults'
          }
        }
      }
    }
  })
  return result.output
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(resolve(root, 'dist'), { recursive: true })
  for (const part of await compilePlayer()) writeFileSync(resolve(root, 'dist', part.fileName), part.code)
}
