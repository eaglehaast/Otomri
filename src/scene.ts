// Generic 2D scene model: size, frame (independent width/height), grid.
// Independent of any animation technique.

export interface Vec2 {
  x: number;
  y: number;
}

export interface FrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Scene {
  readonly width: number;
  readonly height: number;

  // Frame dimensions are independent parameters.
  frameWidth: number;
  frameHeight: number;

  // Frame center position in scene coordinates.
  frameCenter: Vec2;

  constructor(width = 3840, height = 3840, frameWidth = 1080, frameHeight = 1920) {
    this.width = width;
    this.height = height;
    this.frameWidth = frameWidth;
    this.frameHeight = frameHeight;
    this.frameCenter = { x: width / 2, y: height / 2 };
  }

  frameRect(): FrameRect {
    return {
      x: this.frameCenter.x - this.frameWidth / 2,
      y: this.frameCenter.y - this.frameHeight / 2,
      w: this.frameWidth,
      h: this.frameHeight,
    };
  }

  containsPoint(p: Vec2): boolean {
    return p.x >= 0 && p.x <= this.width && p.y >= 0 && p.y <= this.height;
  }

  isInsideFrame(p: Vec2): boolean {
    const r = this.frameRect();
    return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
  }

  moveFrameBy(dx: number, dy: number): void {
    this.frameCenter.x += dx;
    this.frameCenter.y += dy;
  }

  // Grid step chosen so lines stay unobtrusive at any zoom.
  gridStep(): number {
    return 240;
  }
}
