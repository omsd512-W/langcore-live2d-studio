# Portrait Player

Independent browser worker, licensed under AGPL-3.0-only. Copyright 2026
Portrait Player contributors, banana-live2d-player and LangCore Live2D Studio
contributors. Provided without warranty. See [LICENSE](../LICENSE).

Run `npm install --ignore-scripts`, then `node build.mjs` in this directory.
Serve this directory over HTTPS or localhost. Open example.html as described in its source. Start the entry portrait-<hash>.js as a
module Worker. No account, backend, network control endpoint or microphone is
needed. The model and its artwork are separate inputs.

Send an init message with type "init", canvas (transferred OffscreenCanvas),
model (same-origin path to a JSON file with id, render, expressions and rig,
with each rig part's src relative to that file), and view (zoom, panX, panY).
After "ready", send at most one "frame" at a time with now (ms), width, height
(CSS px), dpr, mode (demo, cursor, idle or manual with numeric params), optional pointer (canvas-local x,y)
and optional motion (state, expression ID and numeric params). The "drawn"
reply acknowledges each frame. Send "dispose" before closing. See example.html.

## Corresponding source

- banana-live2d-player 0.18.0, https://github.com/banana-live2d/banana-live2d-player
  at b8502397b23b6d93050239b65a0e38cb787c6ef3. The [complete source and build files](https://github.com/banana-live2d/banana-live2d-player/tree/b8502397b23b6d93050239b65a0e38cb787c6ef3) are pinned to that revision. To build that dependency separately, run pnpm install --frozen-lockfile then pnpm build in its checkout. build.mjs
  adapts the package's DOM measurements and alpha buffer to OffscreenCanvas.
- LangCore Live2D Studio, https://github.com/Misakago/langcore-live2d-studio
  at 5c218e4122683b6711a3696644a0f59477ba550a. studio.ts includes the
  motion and expression functions used here. worker.js adapts the stage loop
  and semantic state blending for message input. Adapted on 2026-12-30.
  On 2027-01-01 (Beijing time), cursor tracking was updated to turn the head
  and shoulders toward the pointer, with the eyes leading and shoulders following.
- The worker does not bundle Studio artwork, audio, editor or example models.
