// Camera: maps scene coordinates to screen pixels and back.
// Fits the whole scene into the viewport (contain). No rotation or zoom yet.
// Independent of any animation technique.

import type { Scene, Vec2 } from "./scene";

export class Camera {
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;

  // Recompute fit for the given viewport size (CSS pixels).
  fit(scene: Scene, viewportW: number, viewportH: number): void {
    if (viewportW <= 0 || viewportH <= 0) return;
    this.scale = Math.min(viewportW / scene.width, viewportH / scene.height);
    this.offsetX = (viewportW - scene.width * this.scale) / 2;
    this.offsetY = (viewportH - scene.height * this.scale) / 2;
  }

  getScale(): number {
    return this.scale;
  }

  sceneToScreen(p: Vec2): Vec2 {
    return {
      x: this.offsetX + p.x * this.scale,
      y: this.offsetY + p.y * this.scale,
    };
  }

  screenToScene(p: Vec2): Vec2 {
    return {
      x: (p.x - this.offsetX) / this.scale,
      y: (p.y - this.offsetY) / this.scale,
    };
  }
}
