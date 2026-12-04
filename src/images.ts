// Cutout Animation technique: imported images placed on the scene.
// Positions are stored in scene coordinates. Rendering-independent helpers only.

import type { Scene, Vec2 } from "./scene";

export interface PlacedImage {
  id: number;
  source: HTMLImageElement;
  pos: Vec2; // top-left corner in scene coordinates
  width: number; // natural size in scene units (no scaling feature yet)
  height: number;
}

let nextId = 1;

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function isAcceptedFile(file: File): boolean {
  return ACCEPTED_TYPES.includes(file.type);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to load image: ${file.name}`));
    };
    img.src = url;
  });
}

export async function importImages(files: File[]): Promise<PlacedImage[]> {
  const accepted = files.filter(isAcceptedFile);
  const sources = await Promise.all(accepted.map(loadImageFromFile));
  return sources.map((source) => ({
    id: nextId++,
    source,
    pos: { x: 0, y: 0 },
    width: source.naturalWidth,
    height: source.naturalHeight,
  }));
}

export function imageRect(img: PlacedImage) {
  return { x: img.pos.x, y: img.pos.y, w: img.width, h: img.height };
}

export function hitTestImage(images: PlacedImage[], p: Vec2): PlacedImage | null {
  // Topmost first (last drawn).
  for (let i = images.length - 1; i >= 0; i--) {
    const r = imageRect(images[i]);
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
      return images[i];
    }
  }
  return null;
}

// Spread multiple newly added images so they don't stack exactly on top of each other.
export function placeNewImages(
  images: PlacedImage[],
  scene: Scene,
  startCount: number
): void {
  let count = 0;
  for (let i = startCount; i < images.length; i++) {
    const img = images[i];
    img.pos = {
      x: scene.width / 2 - img.width / 2 + count * 120,
      y: scene.height / 2 - img.height / 2 + count * 120,
    };
    count++;
  }
}
