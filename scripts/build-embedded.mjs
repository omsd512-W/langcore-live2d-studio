// SPDX-License-Identifier: AGPL-3.0-only
// Standalone browser build. Only read the selected commit, never local artwork or .env files.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
assert.match(revision, /^[a-f0-9]{40}$/)
const modules = realpathSync('node_modules')
const stage = mkdtempSync(join(tmpdir(), 'langcore-embedded-'))
try {
  const archive = execFileSync('git', ['archive', '--format=tar', revision, '--',
    'LICENSE', 'CONTRIBUTORS.md', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'tsconfig.json', 'index.html', 'src', 'config', 'server', 'scripts',
    'public/manifest.webmanifest', 'public/mediapipe/face_landmarker.task',
    ':(exclude)src/characters/*/pack.json'
  ], { maxBuffer: 32 * 1024 * 1024 })
  execFileSync('tar', ['-xf', '-', '-C', stage], { input: archive })
  assert(readFileSync('pnpm-lock.yaml').equals(readFileSync(join(stage, 'pnpm-lock.yaml'))), 'Dependency lock mismatch')
  symlinkSync(modules, join(stage, 'node_modules'), 'junction')
  execFileSync(process.execPath, [join(modules, 'vite/bin/vite.js'), 'build', '--config', 'config/vite.config.ts',
    '--mode', 'embedded', '--target', 'es2022'], {
    cwd: stage, env: { PATH: process.env.PATH, NODE_ENV: 'production', VITE_STUDIO_REVISION: revision },
    stdio: 'inherit'
  })

  const dist = join(stage, 'dist')
  const html = readFileSync(join(dist, 'index.html'), 'utf8')
  const script = html.match(/src="\.\/(assets\/index-[\w-]+\.js)"/)?.[1]
  const style = html.match(/href="\.\/(assets\/index-[\w-]+\.css)"/)?.[1]
  assert(script && style && existsSync(join(dist, script)) && existsSync(join(dist, style)))
  writeFileSync(join(dist, 'entry.json'), JSON.stringify({ revision, script, style }, null, 2) + '\n')

  const licenses = [
    'LangCore Live2D Studio · Copyright (c) 2026 Misakago / LangCore Live2D Studio Contributors.',
    'AGPL-3.0-only · Modified for embedded hosting. See docs/EMBEDDED.md for changes and dates.',
    'https://github.com/omsd512-W/langcore-live2d-studio/tree/' + revision,
    readFileSync(join(stage, 'LICENSE'), 'utf8'),
    readFileSync(join(stage, 'CONTRIBUTORS.md'), 'utf8')
  ]
  for (const name of ['react', 'react-dom', 'lucide-react', 'mediabunny', 'fflate']) {
    licenses.push(name, readFileSync(join(modules, name, 'LICENSE'), 'utf8'))
  }
  const fromReact = createRequire(realpathSync(join(modules, 'react-dom/package.json')))
  const fromPlayer = createRequire(realpathSync(join(modules, 'banana-live2d-player/package.json')))
  licenses.push('scheduler', readFileSync(join(dirname(fromReact.resolve('scheduler')), 'LICENSE'), 'utf8'),
    'pinyin-pro', readFileSync(join(dirname(fromPlayer.resolve('pinyin-pro')), '../LICENSE'), 'utf8'),
    'banana-live2d-player 0.18.0 · https://github.com/banana-live2d/banana-live2d-player/tree/b8502397b23b6d93050239b65a0e38cb787c6ef3',
    readFileSync(join(modules, 'banana-live2d-player/LICENSE.md'), 'utf8'),
    'Google MediaPipe · Apache-2.0', readFileSync(join(modules, 'typescript/LICENSE.txt'), 'utf8'))
  writeFileSync(join(dist, 'LICENSE.txt'), licenses.join('\n\n'))
  const out = 'dist-embedded'
  rmSync(out, { recursive: true, force: true })
  cpSync(dist, out, { recursive: true })
  console.log('Embedded Studio:', revision)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
