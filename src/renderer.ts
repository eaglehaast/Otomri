// Renders the scene onto a canvas: background, grid, images, frame border, dimmed area.
// Uses only Scene + Camera; placed images are passed in as plain data.

import { Scene } from "./scene";
import { Camera } from "./camera";
import type { PlacedImage } from "./images";
import { frameAtTime } from "./frames";
import { CORNER_LIST, renderOrigin, displayRect, displayPivot, displayCornerPos, displayRotation, displayScale, displayOpacity, displayFrameRect } from "./render";

const HANDLE_SIZE = 9; // screen px: square corner marker side
export const HANDLE_HIT = 10; // screen px: grab radius around a corner marker
const PIVOT_RADIUS = 5; // screen px: pivot dot radius
export const PIVOT_HIT = 9; // screen px: grab radius around the pivot dot

// Editor chrome options: what the pass draws around the actual content.
// Defaults match the editor view; Preview passes an all-off config so only
// the frame-clipped content is rendered (see renderWorkspacePreview).
export interface RenderChrome {
  grid: boolean; // background grid lines
  frameOverlay: boolean; // dimmed area outside the frame + frame border
  sceneOutline: boolean; // thin rectangle around the whole scene
  selection: boolean; // selection box, corner handles, pivot dot
}

const EDITOR_CHROME: RenderChrome = {
  grid: true,
  frameOverlay: true,
  sceneOutline: true,
  selection: true,
};

export function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  images: PlacedImage[] = [],
  selectedId: number | null = null,
  showFrame = true,
  time = 0, // shared scene time (seconds) used to resolve animated frames
  animate = false, // apply positional keyframes (Animation mode)
  chrome: RenderChrome = EDITOR_CHROME
): void {
  ctx.clearRect(0, 0, viewportW, viewportH);

  const origin = camera.sceneToScreen({ x: 0, y: 0 });
  const sw = scene.width * camera.getScale();
  const sh = scene.height * camera.getScale();

  // Scene background
  ctx.fillStyle = "#15181d";
  ctx.fillRect(origin.x, origin.y, sw, sh);

  // Grid (unobtrusive)
  const step = scene.gridStep() * camera.getScale();
  if (chrome.grid && step >= 4) {
    ctx.strokeStyle = "rgba(214, 218, 225, 0.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= scene.width; x += scene.gridStep()) {
      const sx = Math.round(origin.x + x * camera.getScale()) + 0.5;
      ctx.moveTo(sx, origin.y);
      ctx.lineTo(sx, origin.y + sh);
    }
    for (let y = 0; y <= scene.height; y += scene.gridStep()) {
      const sy = Math.round(origin.y + y * camera.getScale()) + 0.5;
      ctx.moveTo(origin.x, sy);
      ctx.lineTo(origin.x + sw, sy);
    }
    ctx.stroke();
  }

  // Placed images (scene coordinates, display size)
  const scale = camera.getScale();
  ctx.save();
  ctx.beginPath();
  ctx.rect(origin.x, origin.y, sw, sh);
  ctx.clip();
  for (const img of images) {
    // Resolve the frame active at the shared scene time; objects with a single
    // frame (no animation) always render their original image. Positional
    // keyframes shift the object only while animating (Animation mode).
    const frame = frameAtTime(img.anim, time) ?? { source: img.source };
    const o = renderOrigin(img, time, animate);
    const tl = camera.sceneToScreen(o);
    const s = displayScale(img, time, animate);
    const pw = img.width * s * scale;
    const ph = img.height * s * scale;
    const rot = displayRotation(img, time, animate);
    // Opacity applies in every mode: base parameter in Scene/Camera, keyframe
    // track (interpolated) in Animation. Never touches the stored base value.
    const alpha = displayOpacity(img, time, animate);
    ctx.save();
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (rot || s !== 1) {
      // Transform around the display pivot; geometry mirrors hitTestImage/displayCornerPos.
      const pv = camera.sceneToScreen(displayPivot(img, time, animate));
      ctx.translate(pv.x, pv.y);
      if (rot) ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(frame.source.element, -pw / 2, -ph / 2, pw, ph);
    } else {
      ctx.drawImage(frame.source.element, tl.x, tl.y, pw, ph);
    }
    ctx.restore();
  }
  ctx.restore();

  // Frame rectangle in screen coordinates (Camera / Animation modes).
  // While animating, the displayed rect follows the camera keyframe tracks:
  // the frame border visibly moves and rescales with the artistic camera.
  if (showFrame && chrome.frameOverlay) {
    const r = displayFrameRect(scene, time, animate);
    const tl = camera.sceneToScreen({ x: r.x, y: r.y });
    const fw = r.w * camera.getScale();
    const fh = r.h * camera.getScale();

    // Dim everything inside the scene outside the frame (even-odd hole)
    ctx.save();
    ctx.beginPath();
    ctx.rect(origin.x, origin.y, sw, sh);
    ctx.rect(tl.x, tl.y, fw, fh);
    ctx.fillStyle = "rgba(5, 6, 8, 0.55)";
    ctx.fill("evenodd");
    ctx.restore();

    // Frame border
    ctx.strokeStyle = "rgba(230, 233, 239, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tl.x, tl.y, fw, fh);
  }

  // Scene outline
  if (chrome.sceneOutline) {
    ctx.strokeStyle = "rgba(38, 43, 51, 1)";
    ctx.lineWidth = 1;
    ctx.strokeRect(origin.x + 0.5, origin.y + 0.5, sw - 1, sh - 1);
  }

  // Selection: rotated bounding box with four corner markers and a pivot dot
  // (drawn above the dim layer). Same geometry as rendering / hit-testing.
  const selected = chrome.selection ? images.find((i) => i.id === selectedId) : undefined;
  if (selected) {
    const r = displayRect(selected, time, animate);
    const pv = camera.sceneToScreen(displayPivot(selected, time, animate));
    ctx.save();
    ctx.translate(pv.x, pv.y);
    ctx.rotate((displayRotation(selected, time, animate) * Math.PI) / 180);
    ctx.strokeStyle = "#7fb3ff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-r.w * scale / 2, -r.h * scale / 2, r.w * scale, r.h * scale);
    ctx.restore();

    ctx.fillStyle = "#7fb3ff";
    ctx.strokeStyle = "#0d0f12";
    ctx.lineWidth = 1;
    for (const corner of CORNER_LIST) {
      const c = camera.sceneToScreen(displayCornerPos(selected, corner, time, animate));
      ctx.fillRect(c.x - HANDLE_SIZE / 2, c.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
      ctx.strokeRect(
        c.x - HANDLE_SIZE / 2,
        c.y - HANDLE_SIZE / 2,
        HANDLE_SIZE,
        HANDLE_SIZE
      );
    }

    // Pivot marker: small dot at the rotation center.
    ctx.beginPath();
    ctx.arc(pv.x, pv.y, PIVOT_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd27f";
    ctx.fill();
    ctx.strokeStyle = "#0d0f12";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// Corner marker under the given screen point, or null.
export function hitTestHandle(
  camera: Camera,
  img: PlacedImage,
  screen: { x: number; y: number },
  t = 0,
  animate = false
): ("nw" | "ne" | "sw" | "se") | null {
  for (const corner of CORNER_LIST) {
    const c = camera.sceneToScreen(displayCornerPos(img, corner, t, animate));
    if (Math.abs(c.x - screen.x) <= HANDLE_HIT && Math.abs(c.y - screen.y) <= HANDLE_HIT) {
      return corner;
    }
  }
  return null;
}

// True if the screen point is over the pivot dot of the image.
export function hitTestPivot(
  camera: Camera,
  img: PlacedImage,
  screen: { x: number; y: number },
  t = 0,
  animate = false
): boolean {
  const p = camera.sceneToScreen(displayPivot(img, t, animate));
  return Math.hypot(p.x - screen.x, p.y - screen.y) <= PIVOT_HIT;
}

// Clean frame preview: renders the same scene data through the same code path
// as renderScene (identical content resolution), but with every editor overlay
// turned off and everything outside the camera frame clipped away. The frame's
// aspect ratio is preserved: the canvas is sized to fit the frame inside the
// given box. No second animation model here — callers pass the shared timeline
// time and animate flag they already use for the editor view. While animating,
// the displayed frame rect includes the camera keyframe tracks: the preview
// window stays fixed at the frame size while its contents pan/zoom according
// to the animated camera center and zoom.
export function renderWorkspacePreview(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  images: PlacedImage[],
  boxW: number,
  boxH: number,
  time: number,
  animate: boolean
): void {
  const r = displayFrameRect(scene, time, animate);
  // Uniform scale that fits the frame into the box: proportions are preserved.
  const k = Math.min(boxW / r.w, boxH / r.h);
  const w = Math.max(1, Math.floor(r.w * k));
  const h = Math.max(1, Math.floor(r.h * k));
  const dpr = window.devicePixelRatio || 1;
  if (ctx.canvas.width !== w * dpr || ctx.canvas.height !== h * dpr) {
    ctx.canvas.width = w * dpr;
    ctx.canvas.height = h * dpr;
  }
  ctx.canvas.style.width = `${w}px`;
  ctx.canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Point the shared camera at the frame: its top-left corner maps to (0,0)
  // of the preview canvas. This mutates no scene data; the editor calls
  // camera.fit() before every draw, so leaving the preview restores the
  // fitted transform automatically on the next repaint.
  camera.setTransform(k, -r.x * k, -r.y * k);

  ctx.fillStyle = "#000"; // clear the whole canvas (letterbox-safe base)
  ctx.fillRect(0, 0, w, h);

  // Same rendering mechanism, no grid / dimming / borders / selection.
  renderScene(ctx, scene, camera, w, h, images, null, false, time, animate, {
    grid: false,
    frameOverlay: false,
    sceneOutline: false,
    selection: false,
  });

  // Clip out everything beyond the frame edges: paint the margins black.
  // (Only visible when rounding leaves a sub-pixel strip.)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.rect(0, 0, r.w * k, r.h * k); // frame area becomes a hole (evenodd)
  ctx.fillStyle = "#000";
  ctx.fill("evenodd");
  ctx.restore();
}
