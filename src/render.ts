// Shared geometry helpers for rendering and hit-testing placed images.
// Single source of truth for where an object actually appears at scene time t:
// keyframe position (when animating) + active frame offset. Base pos/size and
// layer order are never modified here.

import type { PlacedImage } from "./images";
import { frameAtTime } from "./frames";
import { positionAtTime } from "./keyframes";
import type { Corner } from "./images";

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
