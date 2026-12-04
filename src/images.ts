// Cutout Animation technique: imported images placed on the scene.
// Positions are stored in scene coordinates. Rendering-independent helpers only.

import type { Scene, Vec2 } from "./scene";
import type { FrameSequence } from "./frames";
import { createSequence, makeFrame, nextFrameId } from "./frames";
import type { PositionTrack } from "./keyframes";
import { createTrack, nextKeyframeId } from "./keyframes";

export interface ImageSource {
  element: HTMLImageElement;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface PlacedImage {
  id: number;
  source: ImageSource; // shared between duplicates; never modified
  pos: Vec2; // top-left corner in scene coordinates
  width: number; // display size in scene units (scale changes this only)
  height: number;
  anim: FrameSequence; // frame sequence; the original image is its first state
  track: PositionTrack; // positional keyframes; pos itself is the base position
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
      img.dataset.fileName = file.name;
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
  return sources.map((element) => {
    const source: ImageSource = {
      element,
      name: element.dataset.fileName ?? "image",
      naturalWidth: element.naturalWidth,
      naturalHeight: element.naturalHeight,
    };
    return {
      id: nextId++,
      source,
      pos: { x: 0, y: 0 },
      width: source.naturalWidth,
      height: source.naturalHeight,
      anim: createSequence(makeFrame(source)), // original image = first state
      track: createTrack(),
    };
  });
}

// Independent copy that shares the same original image source.
export function duplicateImage(img: PlacedImage): PlacedImage {
  return {
    id: nextId++,
    source: img.source,
    pos: { x: img.pos.x + 120, y: img.pos.y + 120 },
    width: img.width,
    height: img.height,
    // Same frame sources and settings, but an independent sequence object so
    // later frame edits on one copy don't affect the other.
    anim: {
      loop: img.anim.loop,
      frames: img.anim.frames.map((f) => ({ ...f, id: nextFrameId() })),
    },
    track: {
      keyframes: img.track.keyframes.map((k) => ({ ...k, id: nextKeyframeId() })),
    },
  };
}

export function imageRect(img: PlacedImage) {
  return { x: img.pos.x, y: img.pos.y, w: img.width, h: img.height };
}

// Hit-testing uses the base rectangle: object interaction happens in Scene
// mode, where keyframe animation is not applied.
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

export type Corner = "nw" | "ne" | "sw" | "se";

export const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];

// Corner marker position in scene coordinates.
export function cornerPos(img: PlacedImage, corner: Corner): Vec2 {
  return {
    x: corner === "nw" || corner === "sw" ? img.pos.x : img.pos.x + img.width,
    y: corner === "nw" || corner === "ne" ? img.pos.y : img.pos.y + img.height,
  };
}

// Resize with preserved aspect ratio: the opposite corner stays fixed.
// Only display size changes; the original image source is untouched.
export function resizeImagePreservingAspect(
  img: PlacedImage,
  corner: Corner,
  p: Vec2
): void {
  const anchor = cornerPos(img, corner === "nw" ? "se" : corner === "ne" ? "sw" : "nw");
  const aspect = img.source.naturalWidth / img.source.naturalHeight;
  let w = Math.abs(p.x - anchor.x);
  let h = w / aspect;
  if (h < 1) {
    h = 1;
    w = h * aspect;
  }
  const left = corner === "nw" || corner === "sw" ? anchor.x - w : anchor.x;
  const top = corner === "nw" || corner === "ne" ? anchor.y - h : anchor.y;
  img.width = w;
  img.height = h;
  img.pos = { x: left, y: top };
}
