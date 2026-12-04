// Shared geometry helpers for rendering and hit-testing placed images.
// Single source of truth for where an object actually appears at scene time t:
// keyframe position (when animating) + active frame offset. Base pos/size and
// layer order are never modified here.

import type { PlacedImage } from "./images";
import { frameAtTime } from "./frames";
import { positionAtTime } from "./keyframes";
import type { Corner } from "./images";
import type { Vec2 } from "./scene";

export const CORNER_LIST: Corner[] = ["nw", "ne", "sw", "se"];

// Top-left corner of the object as displayed at scene time t.
// animate=false (Scene mode) -> plain img.pos, ignoring keyframes.
export function renderOrigin(img: PlacedImage, t: number, animate: boolean) {
  if (!animate) return { x: img.pos.x, y: img.pos.y };
  const pos = positionAtTime(img, t);
  const frame = frameAtTime(img.anim, t);
  return { x: pos.x + (frame?.offsetX ?? 0), y: pos.y + (frame?.offsetY ?? 0) };
}

// Displayed rectangle in scene coordinates at time t.
export function displayRect(img: PlacedImage, t: number, animate: boolean) {
  const o = renderOrigin(img, t, animate);
  return { x: o.x, y: o.y, w: img.width, h: img.height };
}

// Topmost image whose displayed rectangle (at time t) contains the scene
// point p. Same geometry as rendering — single source of truth.
export function hitTestImage(
  images: PlacedImage[],
  p: Vec2,
  t: number,
  animate: boolean
): PlacedImage | null {
  // Topmost first (last drawn).
  for (let i = images.length - 1; i >= 0; i--) {
    const r = displayRect(images[i], t, animate);
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
      return images[i];
    }
  }
  return null;
}

// Corner marker position in scene coordinates at time t.
export function displayCornerPos(
  img: PlacedImage,
  corner: Corner,
  t: number,
  animate: boolean
) {
  const r = displayRect(img, t, animate);
  return {
    x: corner === "nw" || corner === "sw" ? r.x : r.x + r.w,
    y: corner === "nw" || corner === "ne" ? r.y : r.y + r.h,
  };
}
