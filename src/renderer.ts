// Renders the scene onto a canvas: background, grid, images, frame border, dimmed area.
// Uses only Scene + Camera; placed images are passed in as plain data.

import { Scene } from "./scene";
import { Camera } from "./camera";
import type { PlacedImage } from "./images";

export function renderScene(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  images: PlacedImage[] = [],
  selectedId: number | null = null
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
  if (step >= 4) {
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

  // Placed images (scene coordinates, natural size)
  const scale = camera.getScale();
  ctx.save();
  ctx.beginPath();
  ctx.rect(origin.x, origin.y, sw, sh);
  ctx.clip();
  for (const img of images) {
    const tl = camera.sceneToScreen(img.pos);
    ctx.drawImage(img.source, tl.x, tl.y, img.width * scale, img.height * scale);
  }
  ctx.restore();

  // Selection outline
  const selected = images.find((i) => i.id === selectedId);
  if (selected) {
    const tl = camera.sceneToScreen(selected.pos);
    ctx.strokeStyle = "#7fb3ff";
    ctx.lineWidth = 2;
    ctx.strokeRect(tl.x, tl.y, selected.width * scale, selected.height * scale);
  }

  // Frame rectangle in screen coordinates
  const r = scene.frameRect();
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

  // Scene outline
  ctx.strokeStyle = "rgba(38, 43, 51, 1)";
  ctx.lineWidth = 1;
  ctx.strokeRect(origin.x + 0.5, origin.y + 0.5, sw - 1, sh - 1);
}
