import type { ParamValues } from '../types/live2d';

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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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
