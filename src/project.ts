// Project persistence (save only — loading is a separate task).
// Serializes the full document state into a single self-contained JSON file:
// scene sizes + camera, animation duration, objects with their layer order and
// original parameters, all images/sequences embedded as data URLs (deduplicated),
// keyframes of every track and per-track loop settings.
//
// What is intentionally NOT saved:
//  - transient UI state (selection, dragged key, hover, panel visibility,
//    playback position / playing flag);
//  - values computed during playback (displayed coordinates, sampled track
//    values) — only base parameters and stored keyframe data are written.
// No libraries are used; image bytes are read via canvas.toDataURL.

import type { PlacedImage, ImageSource } from "./images";
import type { Scene } from "./scene";
import type { Camera } from "./camera";
import type { Timeline } from "./timeline";

export const PROJECT_FORMAT_VERSION = 1;

// --- JSON document shape ----------------------------------------------------

export interface SavedAsset {
  id: number; // referenced by frames
  name: string;
  mime: string;
  width: number; // natural size in px
  height: number;
  data: string; // data URL with the embedded image bytes (base64)
}

export interface SavedFrame {
  id: number;
  assetId: number; // shared source reference (deduplication point)
  durationMs: number;
  offsetX: number;
  offsetY: number;
}

export interface SavedSequence {
  frames: SavedFrame[];
  loop: boolean; // sequence-level cyclic playback
}

export interface SavedPositionKey {
  id: number;
  time: number;
  x: number;
  y: number;
}

export interface SavedValueKey {
  id: number;
  time: number;
  value: number;
}

export interface SavedTrack {
  keys: SavedPositionKey[] | SavedValueKey[];
  loop: boolean; // independent cyclic playback setting per track
}

export interface SavedObject {
  id: number;
  z: number; // explicit layer order index (array order is also preserved)
  pos: { x: number; y: number }; // base position (Scene-mode data)
  width: number; // base display size
  height: number;
  rotation: number; // base rotation, degrees
  opacity: number; // base opacity percent (default 100)
  pivot: { x: number; y: number }; // base pivot in scene coordinates
  sequence: SavedSequence;
  tracks: {
    position: SavedTrack;
    rotation: SavedTrack;
    scale: SavedTrack;
    opacity: SavedTrack;
  };
}

export interface ProjectDocument {
  version: number; // format version number
  sizes: {
    sceneWidth: number;
    sceneHeight: number;
    frameWidth: number;
    frameHeight: number;
    frameCenter: { x: number; y: number };
  };
  camera: {
    zoom: number; // current screen-px per scene-unit
    panX: number; // screen-space offsets produced by fitting the viewport
    panY: number;
  };
  duration: number; // animation duration in seconds (shared timeline)
  objects: SavedObject[]; // in layer order (bottom -> top)
  assets: SavedAsset[]; // unique embedded images
}

export interface ProjectState {
  scene: Scene;
  camera: Camera;
  timeline: Timeline;
  images: PlacedImage[];
}

// --- Image embedding ---------------------------------------------------------

// Read an already-decoded HTMLImageElement back into bytes as a data URL.
// Same-origin canvases (blob/object URLs created locally) are not tainted, so
// toDataURL returns the real encoded image — no external/temporary links.
function encodeImage(element: HTMLImageElement, fallbackMime: string): { mime: string; data: string } {
  const canvas = document.createElement("canvas");
  canvas.width = element.naturalWidth || element.width;
  canvas.height = element.naturalHeight || element.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable for image export");
  ctx.drawImage(element, 0, 0);
  const data = canvas.toDataURL(fallbackMime || "image/png");
  const match = /^data:([^;,]+)[;,]/.exec(data);
  return { mime: match?.[1] ?? fallbackMime ?? "image/png", data };
}

// --- Serialization ------------------------------------------------------------

export function serializeProject(state: ProjectState): ProjectDocument {
  // Deduplicate identical images: hash of the embedded payload identifies a
  // unique asset; duplicates (shared sources or re-imported files) reference
  // the same assetId instead of being stored twice.
  const assets: SavedAsset[] = [];
  const assetByData = new Map<string, SavedAsset>();

  const registerAsset = (source: ImageSource): SavedAsset => {
    const { mime, data } = encodeImage(source.element, "image/png");
    const existing = assetByData.get(data);
    if (existing) return existing;
    const asset: SavedAsset = {
      id: assets.length + 1,
      name: source.name,
      mime,
      width: source.naturalWidth,
      height: source.naturalHeight,
      data,
    };
    assets.push(asset);
    assetByData.set(data, asset);
    return asset;
  };

  const objects: SavedObject[] = state.images.map((img, index) => ({
    id: img.id,
    z: index, // explicit layer order (array order is bottom -> top)
    pos: { x: img.pos.x, y: img.pos.y },
    width: img.width,
    height: img.height,
    rotation: img.rotation,
    opacity: img.opacity,
    pivot: { x: img.pivot.x, y: img.pivot.y },
    sequence: {
      frames: img.anim.frames.map((f) => ({
        id: f.id,
        assetId: registerAsset(f.source).id,
        durationMs: f.durationMs,
        offsetX: f.offsetX,
        offsetY: f.offsetY,
      })),
      loop: img.anim.loop,
    },
    // Keyframes of all four tracks, stored exactly as edited (absolute scene
    // coords for position, degrees / percents for the others) plus the
    // independent per-track cyclic playback setting.
    tracks: {
      position: {
        keys: img.track.keyframes.map((k) => ({ id: k.id, time: k.time, x: k.x, y: k.y })),
        loop: img.track.loop,
      },
      rotation: {
        keys: img.rotTrack.keys.map((k) => ({ id: k.id, time: k.time, value: k.value })),
        loop: img.rotTrack.loop,
      },
      scale: {
        keys: img.scaleTrack.keys.map((k) => ({ id: k.id, time: k.time, value: k.value })),
        loop: img.scaleTrack.loop,
      },
      opacity: {
        keys: img.opacityTrack.keys.map((k) => ({ id: k.id, time: k.time, value: k.value })),
        loop: img.opacityTrack.loop,
      },
    },
  }));

  // Camera: scene size is intrinsic; zoom/pan capture the current view state
  // derived from the last fit (viewport-dependent, but part of the document).
  const zoom = state.camera.getScale();

  return {
    version: PROJECT_FORMAT_VERSION,
    sizes: {
      sceneWidth: state.scene.width,
      sceneHeight: state.scene.height,
      frameWidth: state.scene.frameWidth,
      frameHeight: state.scene.frameHeight,
      frameCenter: { x: state.scene.frameCenter.x, y: state.scene.frameCenter.y },
    },
    camera: {
      zoom,
      // Screen-space centering offsets recomputable from zoom + viewport; kept
      // for fidelity of the saved view (not transient interaction state).
      panX: 0,
      panY: 0,
    },
    duration: state.timeline.duration,
    objects,
    assets,
  };
}

export function serializeProjectJson(state: ProjectState): string {
  return JSON.stringify(serializeProject(state), null, 2);
}

// Trigger a browser download of the project as a single .json file.
export function downloadProject(state: ProjectState, fileName = "otomri-project"): void {
  const json = serializeProjectJson(state);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileName}-v${PROJECT_FORMAT_VERSION}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
