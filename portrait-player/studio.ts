/*! SPDX-License-Identifier: AGPL-3.0-only
 * LangCore Live2D Studio contributors · 5c218e4122683b6711a3696644a0f59477ba550a
 * 2026-12-30 — extracted the pure frame functions from engine/cursorGaze,
 * hooks/renderLoopCore, engine/agentTimeline and characters/expressions.
 * Removed UI-only types, compiled the same defaults as App.tsx.
 */
import {
  PARAM_DEFINITIONS, EXPRESSION_PRESETS, type ExpressionPreset as BasePreset,
  type ParamId, type ParamValues, type PhysicsConfig
} from 'banana-live2d-player'

type ExpressionPreset = BasePreset & { partVisibility?: Record<string, boolean> }
type CharacterExpressionSpec = ExpressionPreset
type CharacterPack = { expressions?: readonly CharacterExpressionSpec[] }
type AgentSemanticState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'working' | 'error'

export const DEFAULT_PHYSICS_CONFIG: PhysicsConfig = {
  enabled: true,
  hairStiffness: 1.0,
  hairDamping: 0.72,
  eyeJellyIntensity: 1.15,
  clothIntensity: 1.15,
  earBounce: 1.1,
  bustIntensity: 1.0,
  bustSoftness: 1.0,
  breathEnabled: true,
  breathSpeed: 1.0,
  breathAmp: 1.0,
  autoBlink: true,
  blinkInterval: 3.4,
  ledPulse: true,
};

export interface EyeGazeAnchor {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CursorGazeTargets {
  eyeTargetX: number;
  eyeTargetY: number;
  headTargetX: number;
  headTargetY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Demo coordinates are normalized to [-1, 1]. An invalid axis points straight ahead. */
export function normalizeCursorTarget(x: number, y: number): Point2D {
  return {
    x: Number.isFinite(x) ? clamp(x, -1, 1) : 0,
    y: Number.isFinite(y) ? clamp(y, -1, 1) : 0,
  };
}

/**
 * Resolve normalized eye and head/body cursor gaze targets.
 * Anchors to the rendered eye midpoint when pointer client coordinates and an eye anchor
 * are both available, and zeros head/body targets when `eyesOnly` is enabled.
 */
export function computeCursorGazeTargets(input: {
  cursorTarget: Point2D;
  pointerClient: Point2D | null;
  eyeAnchor: EyeGazeAnchor | null;
  eyesOnly: boolean;
}): CursorGazeTargets {
  let eyeTargetX = clamp(input.cursorTarget.x, -1, 1);
  let eyeTargetY = clamp(input.cursorTarget.y, -1, 1);
  let headTargetX = eyeTargetX;
  let headTargetY = eyeTargetY;

  if (input.pointerClient && input.eyeAnchor) {
    const rx = Math.max(1, input.eyeAnchor.radiusX);
    const ry = Math.max(1, input.eyeAnchor.radiusY);
    const dx = input.pointerClient.x - input.eyeAnchor.x;
    const dy = -(input.pointerClient.y - input.eyeAnchor.y);
    eyeTargetX = Math.tanh((dx / rx) * 1.32) || 0;
    eyeTargetY = Math.tanh((dy / ry) * 1.32) || 0;
    headTargetX = Math.tanh((dx / (rx * 1.45)) * 1.12) || 0;
    headTargetY = Math.tanh((dy / (ry * 1.45)) * 1.12) || 0;
  }

  if (input.eyesOnly) {
    headTargetX = 0;
    headTargetY = 0;
  }

  return { eyeTargetX, eyeTargetY, headTargetX, headTargetY };
}

/** Let the eyes lead, then the head, then the shoulders, independently of frame rate. */
export function stepCursorGaze(
  eyeSmooth: Point2D,
  headSmooth: Point2D,
  targets: CursorGazeTargets,
  dt: number,
  bodySmooth?: Point2D
): void {
  const safeDt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const eyeAlpha = 1 - Math.exp(-15.5 * safeDt);
  const headAlpha = 1 - Math.exp(-6.8 * safeDt);
  const ex = Number.isFinite(eyeSmooth.x) ? eyeSmooth.x : 0;
  const ey = Number.isFinite(eyeSmooth.y) ? eyeSmooth.y : 0;
  const hx = Number.isFinite(headSmooth.x) ? headSmooth.x : 0;
  const hy = Number.isFinite(headSmooth.y) ? headSmooth.y : 0;
  const tex = Number.isFinite(targets.eyeTargetX) ? targets.eyeTargetX : ex;
  const tey = Number.isFinite(targets.eyeTargetY) ? targets.eyeTargetY : ey;
  const thx = Number.isFinite(targets.headTargetX) ? targets.headTargetX : hx;
  const thy = Number.isFinite(targets.headTargetY) ? targets.headTargetY : hy;
  eyeSmooth.x = lerp(ex, tex, eyeAlpha);
  eyeSmooth.y = lerp(ey, tey, eyeAlpha);
  headSmooth.x = lerp(hx, thx, headAlpha);
  headSmooth.y = lerp(hy, thy, headAlpha);
  if (bodySmooth) {
    const bodyAlpha = 1 - Math.exp(-4.5 * safeDt);
    bodySmooth.x = lerp(Number.isFinite(bodySmooth.x) ? bodySmooth.x : 0, thx, bodyAlpha);
    bodySmooth.y = lerp(Number.isFinite(bodySmooth.y) ? bodySmooth.y : 0, thy, bodyAlpha);
  }
}

/** Apply smoothed eye and head/body cursor gaze offsets onto a working parameter frame. */
export function applyCursorGazeParams(
  working: ParamValues,
  eyeSmooth: Point2D,
  headSmooth: Point2D,
  bodySmooth: Point2D = headSmooth
): void {
  const ex = Number.isFinite(eyeSmooth.x) ? eyeSmooth.x : 0;
  const ey = Number.isFinite(eyeSmooth.y) ? eyeSmooth.y : 0;
  working.ParamEyeBallX = clamp(ex * 0.96, -1, 1);
  working.ParamEyeBallY = clamp(ey * 0.92, -1, 1);

  const hx = Number.isFinite(headSmooth.x) ? headSmooth.x : 0;
  const hy = Number.isFinite(headSmooth.y) ? headSmooth.y : 0;
  if (Math.abs(hx) > 0.0005 || Math.abs(hy) > 0.0005) {
    working.ParamAngleX = clamp(working.ParamAngleX + hx * 22, -30, 30);
    working.ParamAngleY = clamp(working.ParamAngleY + hy * 16, -30, 30);
    working.ParamAngleZ = clamp(working.ParamAngleZ + hx * 1.2, -30, 30);
  }
  const bx = Number.isFinite(bodySmooth.x) ? bodySmooth.x : 0;
  const by = Number.isFinite(bodySmooth.y) ? bodySmooth.y : 0;
  if (Math.abs(bx) > 0.0005 || Math.abs(by) > 0.0005) {
    working.ParamBodyAngleX = clamp(working.ParamBodyAngleX + bx * 6, -15, 15);
    working.ParamBodyAngleY = clamp(working.ParamBodyAngleY + by * 4, -10, 10);
    // The torso pivots far below the neck. Even a small counter-roll pulls the face off target.
    working.ParamBodyAngleZ = clamp(working.ParamBodyAngleZ + bx * 0.35, -12, 12);
    working.ParamArmL = clamp(working.ParamArmL - bx * 0.12 + by * 0.06, -1, 1);
    working.ParamArmR = clamp(working.ParamArmR + bx * 0.12 + by * 0.06, -1, 1);
  }
}

export const MAX_FRAME_DT_SEC = 0.05;
export const EXPRESSION_BLEND_RATE = 11;
export const EXPRESSION_SETTLE_EPSILON = 0.004;
export const STUDIO_UI_SYNC_INTERVAL_SEC = 0.066;

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Clamp frame delta seconds to [0, maxDtSec], guarding against non-monotonic rAF timestamps and tab hitches. */
export function clampFrameDt(
  nowMs: number,
  lastTimeMs: number,
  maxDtSec = MAX_FRAME_DT_SEC
): number {
  return Math.max(0, Math.min((nowMs - lastTimeMs) / 1000, maxDtSec));
}

/**
 * Exponentially interpolate `manualParams` toward `targetExpr` in-place.
 * Returns true once every targeted channel has settled within `EXPRESSION_SETTLE_EPSILON`
 * and been snapped to its exact target value.
 */
export function stepExpressionTarget(
  manualParams: ParamValues,
  targetExpr: Partial<ParamValues>,
  dt: number
): boolean {
  const alpha = 1 - Math.exp(-EXPRESSION_BLEND_RATE * dt);
  let maxDiff = 0;
  for (const k in targetExpr) {
    const targetVal = targetExpr[k as ParamId];
    if (typeof targetVal !== 'number') continue;
    const id = k as ParamId;
    const next = lerp(manualParams[id], targetVal, alpha);
    manualParams[id] = next;
    const diff = Math.abs(next - targetVal);
    if (diff > maxDiff) maxDiff = diff;
  }
  if (maxDiff < EXPRESSION_SETTLE_EPSILON) {
    for (const k in targetExpr) {
      const targetVal = targetExpr[k as ParamId];
      if (typeof targetVal !== 'number') continue;
      manualParams[k as ParamId] = targetVal;
    }
    return true;
  }
  return false;
}

/** Apply the shared Demo mode procedural idle & 5 Hz conversational syllable wave in-place. */
export function applyDemoMotionParams(working: ParamValues, nowMs: number): void {
  const tSec = nowMs / 1000;
  working.ParamAngleX = Math.sin(tSec * 0.92) * 16 + Math.sin(tSec * 0.37) * 4;
  working.ParamAngleY = Math.sin(tSec * 1.2) * 8;
  working.ParamAngleZ = Math.cos(tSec * 0.78) * 7.5;
  working.ParamBodyAngleX = Math.sin(tSec * 0.92 - 0.35) * 7.5;
  working.ParamBodyAngleY = Math.sin(tSec * 1.2 - 0.4) * 3.5;
  working.ParamBodyAngleZ = Math.cos(tSec * 0.78 - 0.32) * 5.2;
  working.ParamArmL = Math.sin(tSec * 1.15) * 0.2;
  working.ParamArmR = Math.sin(tSec * 1.15 + 0.6) * 0.2;
  working.ParamEyeBallX = Math.sin(tSec * 1.35) * 0.7;
  working.ParamEyeBallY = Math.sin(tSec * 0.85) * 0.32;
  const talkGate = Math.max(0, Math.sin(tSec * 0.85));
  // 5 Hz: conversational syllable rate (~4-5 per second); 5.2 rad/s was only 0.83 Hz.
  const syllable = Math.max(0, Math.sin(tSec * Math.PI * 10) * 0.5 + 0.5) * talkGate;
  working.ParamMouthOpenY = Math.max(working.ParamMouthOpenY, syllable * 0.68);
  working.ParamMouthFunnel = Math.max(
    working.ParamMouthFunnel,
    Math.max(0, Math.cos(tSec * 2.1)) * 0.4 * talkGate
  );
  working.ParamMouthForm = lerp(
    working.ParamMouthForm,
    0.35 + Math.sin(tSec * 1.7) * 0.5,
    talkGate * 0.6
  );
}

/** Resolve cursor gaze targets, smooth eye & head states, and apply onto `working`. */
export function stepCursorGazeInto(
  working: ParamValues,
  input: {
    cursorTarget: Point2D;
    pointerClient: Point2D | null;
    eyeAnchor: EyeGazeAnchor | null;
    eyesOnly: boolean;
  },
  eyeSmooth: Point2D,
  headSmooth: Point2D,
  dt: number,
  bodySmooth?: Point2D
): void {
  const targets = computeCursorGazeTargets(input);
  stepCursorGaze(eyeSmooth, headSmooth, targets, dt, bodySmooth);
  applyCursorGazeParams(working, eyeSmooth, headSmooth, bodySmooth);
}

export function sampleSemanticStateMotion(
  state: AgentSemanticState,
  tSec: number
): Partial<Record<ParamId, number>> {
  const t = Number.isFinite(tSec) ? tSec : 0;
  switch (state) {
    case 'idle':
      return {};
    case 'listening':
      return {
        ParamAngleX: Math.sin(t * 0.85) * 3.5,
        ParamAngleY: 2.5 + Math.sin(t * 1.1) * 2.2,
        ParamAngleZ: 3.2 + Math.sin(t * 0.65) * 1.8,
        ParamBodyAngleX: Math.sin(t * 0.85 - 0.25) * 1.8,
        ParamEyeBallX: Math.sin(t * 0.7) * 0.12,
        ParamEyeBallY: 0.08 + Math.sin(t * 0.9) * 0.06,
      };
    case 'thinking':
      return {
        ParamAngleX: -6.5 + Math.sin(t * 0.55) * 4.5,
        ParamAngleY: 5.0 + Math.sin(t * 0.75) * 2.5,
        ParamAngleZ: -7.5 + Math.cos(t * 0.6) * 2.8,
        ParamBodyAngleX: -2.5 + Math.sin(t * 0.55) * 1.8,
        ParamBodyAngleZ: -2.2 + Math.cos(t * 0.6) * 1.2,
        ParamEyeBallX: -0.35 + Math.sin(t * 0.45) * 0.22,
        ParamEyeBallY: 0.32 + Math.cos(t * 0.65) * 0.12,
        ParamBrowLY: 0.12,
        ParamBrowRY: -0.08,
      };
    case 'speaking':
      return {
        ParamAngleX: Math.sin(t * 1.55) * 5.2,
        ParamAngleY: Math.sin(t * 2.3) * 3.2,
        ParamAngleZ: Math.cos(t * 1.15) * 3.4,
        ParamBodyAngleX: Math.sin(t * 1.55 - 0.3) * 2.6,
        ParamBodyAngleZ: Math.cos(t * 1.15 - 0.25) * 1.8,
        ParamArmL: Math.sin(t * 1.8) * 0.12,
        ParamArmR: Math.sin(t * 1.8 + 0.7) * 0.12,
      };
    case 'working':
      return {
        ParamAngleX: 5.5 + Math.sin(t * 0.95) * 3.0,
        ParamAngleY: -6.5 + Math.sin(t * 2.4) * 1.8,
        ParamAngleZ: 2.5 + Math.cos(t * 0.8) * 1.6,
        ParamBodyAngleX: 2.2 + Math.sin(t * 0.95) * 1.2,
        ParamEyeBallX: 0.22 + Math.sin(t * 1.6) * 0.18,
        ParamEyeBallY: -0.28 + Math.sin(t * 1.1) * 0.08,
      };
    case 'error':
      return {
        ParamAngleX: Math.sin(t * 4.2) * 3.2,
        ParamAngleY: -3.5,
        ParamAngleZ: -6.5 + Math.sin(t * 2.1) * 1.5,
        ParamBrowLY: -0.25,
        ParamBrowRY: -0.25,
        ParamBrowLAngle: -0.35,
        ParamBrowRAngle: -0.35,
        ParamEyeBallY: -0.1,
      };
  }
}

const NEUTRAL_EXPRESSION_PARAMS: Partial<ParamValues> = EXPRESSION_PRESETS[0].params;
const PARAM_DEFAULT_BY_ID: Readonly<Record<string, number>> = Object.fromEntries(
  PARAM_DEFINITIONS.map((def) => [def.id, def.defaultValue])
);

const normalizedPresetsCache = new WeakMap<
  readonly CharacterExpressionSpec[],
  readonly ExpressionPreset[]
>();

function buildNormalizedPresets(
  extra: readonly CharacterExpressionSpec[]
): readonly ExpressionPreset[] {
  const cached = normalizedPresetsCache.get(extra);
  if (cached) return cached;

  // Collect any non-facial channels (e.g. ParamAngleZ / ParamBodyAngleZ) touched by this pack's
  // expressions so switching back to 'default' or another expression cleanly resets them to 0.
  const extraChannelDefaults: Partial<ParamValues> = {};
  let hasExtraChannels = false;
  for (const expr of extra) {
    for (const key of Object.keys(expr.params)) {
      if (!(key in NEUTRAL_EXPRESSION_PARAMS) && key in PARAM_DEFAULT_BY_ID) {
        extraChannelDefaults[key as ParamId] = PARAM_DEFAULT_BY_ID[key];
        hasExtraChannels = true;
      }
    }
  }

  const fullNeutralBase: Partial<ParamValues> = hasExtraChannels
    ? { ...NEUTRAL_EXPRESSION_PARAMS, ...extraChannelDefaults }
    : NEUTRAL_EXPRESSION_PARAMS;

  const merged: ExpressionPreset[] = hasExtraChannels
    ? EXPRESSION_PRESETS.map((preset) => ({
        ...preset,
        params: { ...extraChannelDefaults, ...preset.params },
      }))
    : [...EXPRESSION_PRESETS];

  const indexById = new Map<string, number>();
  for (let i = 0; i < merged.length; i++) {
    indexById.set(merged[i].id, i);
  }
  for (const expr of extra) {
    const normalizedExpr: ExpressionPreset = {
      ...expr,
      params: { ...fullNeutralBase, ...expr.params },
    };
    const existingIndex = indexById.get(expr.id);
    if (existingIndex !== undefined) {
      merged[existingIndex] = normalizedExpr;
    } else {
      indexById.set(expr.id, merged.length);
      merged.push(normalizedExpr);
    }
  }

  normalizedPresetsCache.set(extra, merged);
  return merged;
}

/**
 * Single Source of Truth gateway for resolving built-in + pack-declared expression presets.
 *
 * All Studio UI panels, hotkeys, OBS sync, Agent Driver, Plugin Sandbox, and Cubism export
 * must route through this module instead of importing `EXPRESSION_PRESETS` directly.
 *
 * Sparse pack expressions are normalized onto `{ ...EXPRESSION_PRESETS[0].params, ...expr.params }`,
 * and any extra channels touched by pack expressions (such as head roll `ParamAngleZ`) are reset to
 * their `PARAM_DEFINITIONS` default when switching to `'default'` or any other expression.
 */
export function listExpressionPresets(
  pack?: Pick<CharacterPack, 'expressions'> | null
): readonly ExpressionPreset[] {
  const extra = pack?.expressions;
  if (!extra || extra.length === 0) {
    return EXPRESSION_PRESETS;
  }
  return buildNormalizedPresets(extra);
}
