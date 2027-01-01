// SPDX-License-Identifier: AGPL-3.0-only
// Independent portrait player. Stage order and state smoothing adapted from LangCore
// useMainStageRenderLoop / AgentDriverEngine (2026-12-30). See README.md.
import { Live2DPhysicsEngine, Live2DWebGLRenderer, parseRigManifest, createDefaultParams } from 'banana-live2d-player'
import {
  DEFAULT_PHYSICS_CONFIG, clampFrameDt, applyDemoMotionParams, listExpressionPresets,
  stepCursorGazeInto, stepExpressionTarget, sampleSemanticStateMotion
} from './studio.ts'

let renderer, surface, physics, rig, view, presets, parts, active, previous, last, stateStart
let rest = createDefaultParams(), smooth = {}, held = null, fade = 0
const eye = { x: 0, y: 0 }, head = { x: 0, y: 0 }, body = { x: 0, y: 0 }
const center = { x: 0, y: 0 }
const stop = new AbortController()
const rect = { left: 0, top: 0, width: 1, height: 1 }
const notify = type => self.postMessage({ type })

async function resource(url) {
  const address = new URL(url, self.location.href)
  if (address.origin !== self.location.origin) throw Error('External asset')
  const r = await fetch(address, { credentials: 'omit', redirect: 'error', signal: stop.signal })
  if (!r.ok) throw Error('Missing asset')
  return r
}

async function init({ canvas, model, view: frame }) {
  surface = canvas
  surface.getBoundingClientRect = () => rect
  surface.addEventListener('webglcontextlost', fail)
  const url = new URL(model, self.location.href)
  const pack = await (await resource(url)).json()
  rig = parseRigManifest(pack.rig, pack.id)
  parts = rig.parts.map(({ id, visible, opacity }) => ({ id, visible, opacity }))
  presets = new Map(listExpressionPresets(pack).map(p => [p.id, p]))
  view = { ...frame, showMeshWireframe: false, showPivots: false, showBounds: false,
    head9AxisEnabled: true, backgroundStyle: 'transparent' }
  const images = []
  renderer = new Live2DWebGLRenderer(surface, {
    releaseContextOnInitFailure: true,
    async loadImage(src) {
      const file = await resource(new URL(src, url))
      const bitmap = await createImageBitmap(await file.blob(), { premultiplyAlpha: 'premultiply' })
      bitmap.naturalWidth = bitmap.width
      bitmap.naturalHeight = bitmap.height
      images.push(bitmap)
      return bitmap
    }
  })
  try {
    await renderer.loadRig(rig, pack.render, stop.signal)
  } finally {
    for (const image of images) image.close()
  }
  physics = new Live2DPhysicsEngine()
  physics.setChains(rig.physics, rig.physicsFps)
  physics.setHeadRange(rig.headRange)
  physics.setHairTuning(pack.render.hairPhysics)
  physics.reset()
  if (!stop.signal.aborted) notify('ready')
}

function expression(id, dt) {
  const next = presets.get(id) || presets.get('default')
  if (active !== next) {
    active = next
    renderer.updatePartState(Object.fromEntries(parts.map(({ id, visible, opacity }) =>
      [id, { opacity, visible: next.partVisibility?.[id] ?? visible }])))
  }
  stepExpressionTarget(rest, active.params, dt)
}

function drive(pose, motion, now, dt) {
  const state = motion?.state || 'idle'
  const driven = state !== 'idle' || !!motion?.params
  if (state !== previous) {
    stateStart = now
    previous = state
  }
  if (driven) {
    held = null
    const patch = { ...sampleSemanticStateMotion(state, (now - stateStart) / 1000), ...motion?.params }
    const alpha = 1 - Math.exp(-8.5 * dt)
    const next = {}
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(pose, key) || !Number.isFinite(value)) continue
      const start = smooth[key] ?? pose[key]
      next[key] = pose[key] = start + (value - start) * alpha
    }
    smooth = next
  } else if (Object.keys(smooth).length) {
    held = smooth
    smooth = {}
    fade = .35
  }
  if (held) {
    fade = Math.max(0, fade - dt)
    const r = fade / .35, w = r * r * (3 - 2 * r)
    for (const [key, from] of Object.entries(held)) {
      if (!key.startsWith('ParamMouth')) pose[key] += (from - pose[key]) * w
    }
    if (!fade) held = null
  }
}

// faceClientPoint() uses the last rendered camera. A pointer may arrive while
// textures are still loading, before that camera has been set for the first time.
function firstFacePoint(width, height) {
  const modelAspect = rig.canvasWidth / rig.canvasHeight
  const viewAspect = width / height
  const sx = viewAspect > modelAspect ? modelAspect / viewAspect : 1
  const sy = viewAspect > modelAspect ? 1 : viewAspect / modelAspect
  const ex = (rig.eyeLCenter[0] + rig.eyeRCenter[0]) / 2
  const ey = (rig.eyeLCenter[1] + rig.eyeRCenter[1]) / 2
  const x = (ex / rig.canvasWidth * 2 - 1) * sx * view.zoom + view.panX
  const y = -(ey / rig.canvasHeight * 2 - 1) * sy * view.zoom + view.panY
  return { x: (x + 1) / 2 * width, y: (1 - y) / 2 * height }
}

function draw({ now, width, height, dpr, mode, pointer, motion, params }) {
  const first = last === undefined
  const dt = first ? 1 / 60 : clampFrameDt(now, last)
  last = now
  rect.width = surface.clientWidth = width
  rect.height = surface.clientHeight = height
  surface.devicePixelRatio = dpr
  expression(motion?.expression, dt)
  const pose = { ...rest }
  // Manual is a direct, numeric parameter input (as on Studio's slider panel).
  if (mode === 'manual' && params) {
    for (const [id, value] of Object.entries(params)) {
      if (Object.hasOwn(pose, id) && Number.isFinite(value)) pose[id] = value
    }
  }
  if (mode === 'demo') applyDemoMotionParams(pose, now)
  if (mode === 'cursor') {
    const face = pointer && (first ? firstFacePoint(width, height) : renderer.faceClientPoint())
    const anchor = face && { ...face, radiusX: Math.max(120, width * .45), radiusY: Math.max(120, height * .45) }
    stepCursorGazeInto(pose, { cursorTarget: center, pointerClient: pointer,
      eyeAnchor: anchor, eyesOnly: false }, eye, head, dt, body)
  }
  drive(pose, motion, now, dt)
  const finalParams = physics.update(dt, pose, DEFAULT_PHYSICS_CONFIG, true)
  view.timeSec = now / 1000
  renderer.render(finalParams, view)
  notify('drawn')
}

function dispose() {
  stop.abort()
  surface?.removeEventListener('webglcontextlost', fail)
  renderer?.dispose({ releaseContext: true })
  self.close()
}
function fail() {
  if (stop.signal.aborted) return
  notify('error')
  dispose()
}
self.onmessage = ({ data }) => {
  try {
    if (data.type === 'init' && !surface) init(data).catch(fail)
    else if (data.type === 'frame' && physics) draw(data)
    else if (data.type === 'dispose') dispose()
  } catch { fail() }
}
