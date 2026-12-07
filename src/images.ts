// Cutout Animation technique: imported images placed on the scene.
// Positions are stored in scene coordinates. Rendering-independent helpers only.

import type { Scene, Vec2 } from "./scene";
import type { FrameSequence } from "./frames";
import { createSequence, makeFrame, nextFrameId } from "./frames";
import type { PositionTrack, RotationTrack, ScaleTrack, OpacityTrack } from "./keyframes";
import { createTrack, createRotationTrack, createScaleTrack, createOpacityTrack, nextKeyframeId } from "./keyframes";

export interface ImageSource {
  element: HTMLImageElement;
  name: string;
  naturalWidth: number;
  naturalHeight: number;
}

export interface PlacedImage {
  id: number;
  name?: string;
  background?: boolean;
  hidden?: boolean;
  source: ImageSource; // shared between duplicates; never modified
  pos: Vec2; // top-left corner in scene coordinates
  width: number; // display size in scene units (scale changes this only)
  height: number;
  rotation: number; // degrees, around the pivot (base value / static in Scene)
  opacity: number; // base opacity percent 0..100 (default 100; static in Scene)
  pivot: Vec2; // rotation pivot in scene coordinates (default: image center)
  anim: FrameSequence; // frame sequence; the original image is its first state
  track: PositionTrack; // positional keyframes; pos itself is the base position
  rotTrack: RotationTrack; // rotation keyframes; independent of the position track
  scaleTrack: ScaleTrack; // scale keyframes (% of base size); independent tracks
  opacityTrack: OpacityTrack; // opacity keyframes (%); independent track
}

// --- ID reservation helper (used by project loading) -------------------------
// Reserve an explicit id for a restored image: bumps the counter above it so
// subsequent new images get fresh unique ids.
export function reserveImageId(id: number): void {
  if (id >= nextId) nextId = id + 1;
}

// Build an ImageSource from an already-decoded element (project restore path).
export function makeImageSource(
  element: HTMLImageElement,
  name: string
): ImageSource {
  return {
    element,
    name,
    naturalWidth: element.naturalWidth,
    naturalHeight: element.naturalHeight,
  };
}

// Pivot at the image center for a given top-left position and size.
export function centerPivot(pos: Vec2, width: number, height: number): Vec2 {
  return { x: pos.x + width / 2, y: pos.y + height / 2 };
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
      rotation: 0,
      opacity: 100, // default: fully opaque
      pivot: centerPivot({ x: 0, y: 0 }, source.naturalWidth, source.naturalHeight),
      anim: createSequence(makeFrame(source)), // original image = first state
      track: createTrack(),
      rotTrack: createRotationTrack(),
      scaleTrack: createScaleTrack(),
      opacityTrack: createOpacityTrack(),
    };
  });
}

// Independent copy that shares the same original image source.
export function duplicateImage(img: PlacedImage): PlacedImage {
  return {
    id: nextId++,
    name: img.name,
    hidden: img.hidden,
    source: img.source,
    pos: { x: img.pos.x + 120, y: img.pos.y + 120 },
    width: img.width,
    height: img.height,
    rotation: img.rotation,
    opacity: img.opacity,
    pivot: { x: img.pivot.x + 120, y: img.pivot.y + 120 },
    // Same frame sources and settings, but an independent sequence object so
    // later frame edits on one copy don't affect the other.
    anim: {
      loop: img.anim.loop,
      frames: img.anim.frames.map((f) => ({ ...f, id: nextFrameId() })),
    },
    track: {
      keyframes: img.track.keyframes.map((k) => ({ ...k, id: nextKeyframeId() })),
      loop: img.track.loop,
    },
    rotTrack: {
      keys: img.rotTrack.keys.map((k) => ({ ...k, id: nextKeyframeId() })),
      loop: img.rotTrack.loop,
    },
    scaleTrack: {
      keys: img.scaleTrack.keys.map((k) => ({ ...k, id: nextKeyframeId() })),
      loop: img.scaleTrack.loop,
    },
    opacityTrack: {
      keys: img.opacityTrack.keys.map((k) => ({ ...k, id: nextKeyframeId() })),
      loop: img.opacityTrack.loop,
    },
  };
}

export type Corner = "nw" | "ne" | "sw" | "se";

// Spread multiple newly added images so they don't stack exactly on top of each other.
export function placeNewImages(
  images: PlacedImage[],
  scene: Scene,
  startCount: number
): void {
  let count = 0;
  for (let i = startCount; i < images.length; i++) {
    const img = images[i];
    const x = scene.width / 2 - img.width / 2 + count * 120;
    const y = scene.height / 2 - img.height / 2 + count * 120;
    img.pos = { x, y };
    // Pivot follows the new placement (still at the image center).
    img.pivot = centerPivot(img.pos, img.width, img.height);
    count++;
  }
}

// Resize with preserved aspect ratio: the opposite corner stays fixed.
// Only display size changes; the original image source is untouched.
// The pivot keeps its relative position inside the image.
export function resizeImagePreservingAspect(
  img: PlacedImage,
  corner: Corner,
  p: Vec2
): void {
  const anchor =
    corner === "nw" ? { x: img.pos.x + img.width, y: img.pos.y + img.height }
    : corner === "ne" ? { x: img.pos.x, y: img.pos.y + img.height }
    : corner === "sw" ? { x: img.pos.x + img.width, y: img.pos.y }
    : { x: img.pos.x, y: img.pos.y };
  const aspect = img.source.naturalWidth / img.source.naturalHeight;
  let w = Math.abs(p.x - anchor.x);
  let h = w / aspect;
  if (h < 1) {
    h = 1;
    w = h * aspect;
  }
  const left = corner === "nw" || corner === "sw" ? anchor.x - w : anchor.x;
  const top = corner === "nw" || corner === "ne" ? anchor.y - h : anchor.y;
  // Preserve the pivot's normalized offset within the image rectangle.
  const relX = (img.pivot.x - img.pos.x) / img.width;
  const relY = (img.pivot.y - img.pos.y) / img.height;
  img.width = w;
  img.height = h;
  img.pos = { x: left, y: top };
  img.pivot = { x: left + relX * w, y: top + relY * h };
}
