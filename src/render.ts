// Shared geometry helpers for rendering and hit-testing placed images.
// Single source of truth for where an object actually appears at scene time t:
// keyframe position (when animating) + active frame offset. Base pos/size and
// layer order are never modified here.

import type { PlacedImage } from "./images";
import { frameAtTime } from "./frames";
import { positionAtTime, rotationAtTime, scaleAtTime, opacityAtTime, cameraCenterAtTime, cameraZoomAtTime } from "./keyframes";
import type { Corner } from "./images";
import type { Scene, Vec2 } from "./scene";
import type { Keyframe } from "./keyframes";

export const CORNER_LIST: Corner[] = ["nw", "ne", "sw", "se"];

// --- Camera display geometry (artistic composition) --------------------------
// Single source of truth for where the camera frame actually is at scene time t.
// The animated center comes from the scene's camera position track (fallback:
// the static base frameCenter); the zoom percent scales the frame around its
// own center (100% = base frame size). These values define the composition
// only — they never touch the editor view transform (Camera.fit), so workspace
// navigation cannot change what is inside the frame and vice versa.
// animate=false (Scene/Camera editing) -> static base parameters.

export function displayFrameCenter(scene: Scene, t: number, animate: boolean): Vec2 {
  if (!animate) return { x: scene.frameCenter.x, y: scene.frameCenter.y };
  return cameraCenterAtTime(scene.cameraTrack, scene.frameCenter, t);
}

// Displayed zoom factor (1 = 100% of the base frame size) at scene time t.
export function displayCameraZoom(scene: Scene, t: number, animate: boolean): number {
  if (!animate) return 1;
  return Math.max(cameraZoomAtTime(scene.cameraZoomTrack, t), 1) / 100;
}

// Displayed camera frame rectangle in scene coordinates at time t: same center
// as frameRect(), but shrunk/enlarged by the animated zoom around the center.
export function displayFrameRect(scene: Scene, t: number, animate: boolean) {
  const c = displayFrameCenter(scene, t, animate);
  const z = displayCameraZoom(scene, t, animate);
  const w = scene.frameWidth * z;
  const h = scene.frameHeight * z;
  return { x: c.x - w / 2, y: c.y - h / 2, w, h };
}

// Top-left corner of the object as displayed at scene time t.
// animate=false (Scene mode) -> plain img.pos, ignoring keyframes.
export function renderOrigin(img: PlacedImage, t: number, animate: boolean) {
  if (!animate) return { x: img.pos.x, y: img.pos.y };
  const pos = positionAtTime(img, t);
  const frame = frameAtTime(img.anim, t);
  return { x: pos.x + (frame?.offsetX ?? 0), y: pos.y + (frame?.offsetY ?? 0) };
}

// Displayed rotation angle (degrees) at scene time t.
// animate=false (Scene/Camera modes) -> the static img.rotation parameter;
// in Animation mode the rotation keyframe track overrides it when present.
// Single source of truth for rendering, selection box and hit-testing.
export function displayRotation(img: PlacedImage, t: number, animate: boolean): number {
  return animate ? rotationAtTime(img, t) : img.rotation;
}

// Displayed scale factor (1 = 100% of base size) at scene time t.
// Same rule as displayRotation: keyframes apply only while animating.
export function displayScale(img: PlacedImage, t: number, animate: boolean): number {
  return animate ? scaleAtTime(img, t) / 100 : 1;
}

// Displayed opacity (0..1 alpha) at scene time t.
// Same rule as the other display* helpers: in Scene mode the static base
// parameter is used; in Animation mode the opacity keyframe track overrides it
// when present. Single source of truth for rendering.
export function displayOpacity(img: PlacedImage, t: number, animate: boolean): number {
  const percent = animate ? opacityAtTime(img, t) : img.opacity;
  return Math.min(Math.max(percent, 0), 100) / 100;
}

// Displayed rectangle in scene coordinates at time t.
export function displayRect(img: PlacedImage, t: number, animate: boolean) {
  const o = renderOrigin(img, t, animate);
  const s = displayScale(img, t, animate);
  return { x: o.x, y: o.y, w: img.width * s, h: img.height * s };
}

// Pivot in scene coordinates at time t: the stored pivot translated by the
// difference between the displayed top-left and the base pos. This keeps the
// pivot visually attached to the image center (its default) while position
// keyframes / frame offsets move the object — no parallel coordinate system.
export function displayPivot(img: PlacedImage, t: number, animate: boolean): Vec2 {
  const o = renderOrigin(img, t, animate);
  return { x: img.pivot.x + (o.x - img.pos.x), y: img.pivot.y + (o.y - img.pos.y) };
}

// Rotation helpers: rotating a point around the display pivot by the displayed angle.
export function rotateAround(p: Vec2, pivot: Vec2, deg: number): Vec2 {
  if (!deg) return p;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };
}

function invertAround(p: Vec2, pivot: Vec2, deg: number): Vec2 {
  return rotateAround(p, pivot, -deg);
}

// Topmost image whose rotated display rectangle contains the scene point p.
// Same geometry as rendering — single source of truth.
export function hitTestImage(
  images: PlacedImage[],
  p: Vec2,
  t: number,
  animate: boolean
): PlacedImage | null {
  // Topmost first (last drawn).
  for (let i = images.length - 1; i >= 0; i--) {
    const img = images[i];
    const r = displayRect(img, t, animate);
    const local = invertAround(p, displayPivot(img, t, animate), displayRotation(img, t, animate));
    if (local.x >= r.x && local.x <= r.x + r.w && local.y >= r.y && local.y <= r.y + r.h) {
      return img;
    }
  }
  return null;
}

// Corner marker position in scene coordinates at time t (rotation applied).
export function displayCornerPos(
  img: PlacedImage,
  corner: Corner,
  t: number,
  animate: boolean
): Vec2 {
  const r = displayRect(img, t, animate);
  const base = {
    x: corner === "nw" || corner === "sw" ? r.x : r.x + r.w,
    y: corner === "nw" || corner === "ne" ? r.y : r.y + r.h,
  };
  return rotateAround(base, displayPivot(img, t, animate), displayRotation(img, t, animate));
}

// Shift an object's position by a scene-space delta through the single
// coordinate-change mechanism used by both dragging and numeric editing:
// Scene mode (animate=false) moves the base pos; Animation mode moves the
// coordinates of the given selected position keyframe (no key -> no move).
export function translateDisplayed(
  img: PlacedImage,
  dx: number,
  dy: number,
  key: Keyframe | null,
  animate: boolean
): void {
  if (!animate) {
    img.pos = { x: img.pos.x + dx, y: img.pos.y + dy };
    return;
  }
  if (!key) return; // dragging requires a selected position keyframe
  key.x += dx;
  key.y += dy;
}

// Move the pivot so the rotated image stays visually in place: the pre-rotation
// rectangle is repositioned such that the pivot lands on the requested point.
export function setPivotKeepingDisplay(img: PlacedImage, target: Vec2, t: number, animate: boolean): void {
  const oldPivot = displayPivot(img, t, animate);
  const delta = { x: target.x - oldPivot.x, y: target.y - oldPivot.y };
  img.pivot = { x: img.pivot.x + delta.x, y: img.pivot.y + delta.y };
  // Compensate the base position so the displayed rectangle does not shift.
  img.pos = { x: img.pos.x + delta.x, y: img.pos.y + delta.y };
  for (const k of img.track.keyframes) {
    k.x += delta.x;
    k.y += delta.y;
  }
}
