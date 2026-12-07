import { translate } from "./language";
// Project persistence: save and load of the full document as a single
// self-contained JSON file.
// Saves:
// scene sizes + camera, animation duration, objects with their layer order and
// original parameters, all images/sequences embedded as data URLs (deduplicated),
// keyframes of every track and per-track loop settings.
//
// What is intentionally NOT saved:
//  - transient UI state (selection, dragged key, hover, panel visibility,
//    playback position / playing flag);
//  - values computed during playback (displayed coordinates, sampled track
//    values) — only base parameters and stored keyframe data are written.
// Loading validates the version and structure first and rebuilds the very same
// structures (PlacedImage / FrameSequence / tracks) — no parallel scene model.
// The current composition is replaced only after every piece decoded
// successfully; on any error the caller keeps the untouched previous state.
// No libraries are used; image bytes are read via canvas.toDataURL and restored
// via HTMLImageElement decoding of the embedded data URLs.

import type { PlacedImage, ImageSource } from "./images";
import { reserveImageId, makeImageSource } from "./images";
import { Scene } from "./scene";
import type { Camera } from "./camera";
import type { Timeline } from "./timeline";
import type { AnimFrame, FrameSequence } from "./frames";
import { nextFrameId } from "./frames";
import type { Keyframe, RotationKey, ScaleKey, OpacityKey } from "./keyframes";
import { nextKeyframeId } from "./keyframes";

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
  name?: string;
  background?: boolean;
  hidden?: boolean;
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
    enabled?: boolean;
    zoom: number; // current screen-px per scene-unit
    panX: number; // screen-space offsets produced by fitting the viewport
    panY: number;
    // Artistic camera animation tracks (scene-level, independent of objects):
    // position keys carry the animated frame center (x/y in scene units),
    // zoom keys carry percents of the base frame size. Same SavedTrack shape
    // as object tracks — one persistence mechanism for all keyframe data.
    track: SavedTrack;
    zoomTrack: SavedTrack;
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
    name: img.name,
    background: img.background || undefined,
    hidden: img.hidden || undefined,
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
      enabled: state.scene.cameraEnabled,
      zoom,
      // Screen-space centering offsets recomputable from zoom + viewport; kept
      // for fidelity of the saved view (not transient interaction state).
      panX: 0,
      panY: 0,
      // Artistic camera tracks, stored exactly like object tracks: position
      // keys = animated frame center coords, zoom keys = percents.
      track: {
        keys: state.scene.cameraTrack.keyframes.map((k) => ({ id: k.id, time: k.time, x: k.x, y: k.y })),
        loop: state.scene.cameraTrack.loop,
      },
      zoomTrack: {
        keys: state.scene.cameraZoomTrack.keys.map((k) => ({ id: k.id, time: k.time, value: k.value })),
        loop: state.scene.cameraZoomTrack.loop,
      },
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

// --- Loading -----------------------------------------------------------------
// The document is fully validated and every embedded image decoded BEFORE the
// current composition is touched. Any problem throws a ProjectLoadError with a
// human-readable message; the caller then leaves the existing scene intact.

export class ProjectLoadError extends Error {}

export interface LoadedProject {
  scene: Scene;
  cameraZoom: number; // applied by the caller via camera.fit + zoom restore
  duration: number;
  images: PlacedImage[]; // in layer order (bottom -> top)
}

function fail(message: string): never {
  throw new ProjectLoadError(translate(message));
}

function asObject(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${what} has an unexpected shape (object expected).`);
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`${what} must be a finite number.`);
  }
  return value;
}

function asBoolean(value: unknown, what: string): boolean {
  if (typeof value !== "boolean") fail(`${what} must be true or false.`);
  return value;
}

function asArray(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) fail(`${what} must be an array.`);
  return value;
}

function decodeImageElement(dataUrl: string, name: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not decode image "${name}".`));
    img.src = dataUrl;
  });
}

// Validate + rebuild one track of position keys.
function parsePositionTrack(raw: unknown, what: string) {
  const obj = asObject(raw, what);
  const keys = asArray(obj.keys, `${what}.keys`).map((rk, i) => {
    const o = asObject(rk, `${what}.keys[${i}]`);
    return {
      id: nextKeyframeId(),
      time: asNumber(o.time, `${what}.keys[${i}].time`),
      x: asNumber(o.x, `${what}.keys[${i}].x`),
      y: asNumber(o.y, `${what}.keys[${i}].y`),
    } satisfies Keyframe;
  });
  keys.sort((a, b) => a.time - b.time);
  return { keyframes: keys, loop: asBoolean(obj.loop, `${what}.loop`) };
}

// Validate + rebuild one track of scalar keys (rotation / scale / opacity).
function parseValueTrack(raw: unknown, what: string) {
  const obj = asObject(raw, what);
  const keys = asArray(obj.keys, `${what}.keys`).map((rk, i) => {
    const o = asObject(rk, `${what}.keys[${i}]`);
    return {
      id: nextKeyframeId(),
      time: asNumber(o.time, `${what}.keys[${i}].time`),
      value: asNumber(o.value, `${what}.keys[${i}].value`),
    } satisfies RotationKey & ScaleKey & OpacityKey;
  });
  keys.sort((a, b) => a.time - b.time);
  return { keys, loop: asBoolean(obj.loop, `${what}.loop`) };
}

// Parse the JSON text into a full application state. Pure: nothing of the
// current composition is modified — the returned objects are brand new.
export async function deserializeProject(json: string): Promise<LoadedProject> {
  let root: unknown;
  try {
    root = JSON.parse(json);
  } catch {
    fail("The file is not valid JSON.");
  }
  const doc = asObject(root, "Project document");

  const version = asNumber(doc.version, "Project version");
  if (version !== PROJECT_FORMAT_VERSION) {
    fail(
      `Unsupported project format version ${version} (this build reads version ${PROJECT_FORMAT_VERSION}).`
    );
  }

  // Sizes & animation duration.
  const sizes = asObject(doc.sizes, "sizes");
  const sceneWidth = asNumber(sizes.sceneWidth, "sizes.sceneWidth");
  const sceneHeight = asNumber(sizes.sceneHeight, "sizes.sceneHeight");
  const frameWidth = asNumber(sizes.frameWidth, "sizes.frameWidth");
  const frameHeight = asNumber(sizes.frameHeight, "sizes.frameHeight");
  const frameCenter = asObject(sizes.frameCenter, "sizes.frameCenter");
  if (sceneWidth <= 0 || sceneHeight <= 0 || frameWidth <= 0 || frameHeight <= 0) {
    fail("Scene and frame sizes must be positive.");
  }
  const cameraObj = asObject(doc.camera, "camera");
  const cameraZoom = asNumber(cameraObj.zoom, "camera.zoom");
  if (cameraZoom <= 0) fail("Camera zoom must be positive.");
  // Artistic camera tracks: optional for backward compatibility with files
  // saved before camera animation existed; validated with the same track
  // parsers used for object tracks when present.
  let cameraTrack: { keyframes: Keyframe[]; loop: boolean } | null = null;
  let cameraZoomTrack: { keys: ScaleKey[]; loop: boolean } | null = null;
  if (cameraObj.track !== undefined) {
    const t = parsePositionTrack(cameraObj.track, "camera.track");
    cameraTrack = { keyframes: t.keyframes, loop: t.loop };
  }
  if (cameraObj.zoomTrack !== undefined) {
    cameraZoomTrack = parseValueTrack(cameraObj.zoomTrack, "camera.zoomTrack");
  }
  const duration = asNumber(doc.duration, "duration");
  if (duration <= 0) fail("Animation duration must be positive.");

  // Assets: decode every embedded image first — a broken payload aborts the
  // whole load before any state is replaced.
  const rawAssets = asArray(doc.assets, "assets");
  const sources = new Map<number, ImageSource>();
  for (let i = 0; i < rawAssets.length; i++) {
    const ra = asObject(rawAssets[i], `assets[${i}]`);
    const id = asNumber(ra.id, `assets[${i}].id`);
    const name = typeof ra.name === "string" ? ra.name : `image-${id}`;
    const data = ra.data;
    if (typeof data !== "string" || !data.startsWith("data:image/")) {
      fail(`Asset "${name}" does not contain an embedded image.`);
    }
    let element: HTMLImageElement;
    try {
      element = await decodeImageElement(data, name);
    } catch (err) {
      fail((err as Error).message);
    }
    sources.set(id, makeImageSource(element, name));
  }

  // Objects in saved (layer) order, rebuilt as plain PlacedImage structures.
  const rawObjects = asArray(doc.objects, "objects");
  const images: PlacedImage[] = [];
  for (let i = 0; i < rawObjects.length; i++) {
    const ro = asObject(rawObjects[i], `objects[${i}]`);
    const what = `objects[${i}]`;
    const id = asNumber(ro.id, `${what}.id`);
    reserveImageId(id);

    const pos = asObject(ro.pos, `${what}.pos`);
    const pivot = asObject(ro.pivot, `${what}.pivot`);
    const width = asNumber(ro.width, `${what}.width`);
    const height = asNumber(ro.height, `${what}.height`);
    if (width <= 0 || height <= 0) fail(`${what}: object size must be positive.`);

    const seqObj = asObject(ro.sequence, `${what}.sequence`);
    const rawFrames = asArray(seqObj.frames, `${what}.sequence.frames`);
    if (rawFrames.length === 0) fail(`${what}: sequence has no frames.`);
    const frames: AnimFrame[] = rawFrames.map((rf, fi) => {
      const o = asObject(rf, `${what}.sequence.frames[${fi}]`);
      const assetId = asNumber(o.assetId, `${what}.sequence.frames[${fi}].assetId`);
      const source = sources.get(assetId);
      if (!source) fail(`${what}: frame references unknown asset ${assetId}.`);
      return {
        id: nextFrameId(),
        source,
        durationMs: asNumber(o.durationMs, `${what}.sequence.frames[${fi}].durationMs`),
        offsetX: asNumber(o.offsetX, `${what}.sequence.frames[${fi}].offsetX`),
        offsetY: asNumber(o.offsetY, `${what}.sequence.frames[${fi}].offsetY`),
      };
    });
    const anim: FrameSequence = { frames, loop: asBoolean(seqObj.loop, `${what}.sequence.loop`) };

    const tracks = asObject(ro.tracks, `${what}.tracks`);
    const position = parsePositionTrack(tracks.position, `${what}.tracks.position`);
    const rotation = parseValueTrack(tracks.rotation, `${what}.tracks.rotation`);
    const scale = parseValueTrack(tracks.scale, `${what}.tracks.scale`);
    const opacity = parseValueTrack(tracks.opacity, `${what}.tracks.opacity`);

    images.push({
      id,
      name: typeof ro.name === "string" ? ro.name : undefined,
      background: ro.background === true && frames.length === 1,
      hidden: ro.hidden === true || undefined,
      source: frames[0].source, // original image = first frame's source
      pos: { x: asNumber(pos.x, `${what}.pos.x`), y: asNumber(pos.y, `${what}.pos.y`) },
      width,
      height,
      rotation: asNumber(ro.rotation, `${what}.rotation`),
      opacity: asNumber(ro.opacity, `${what}.opacity`),
      pivot: { x: asNumber(pivot.x, `${what}.pivot.x`), y: asNumber(pivot.y, `${what}.pivot.y`) },
      anim,
      track: position,
      rotTrack: rotation,
      scaleTrack: scale,
      opacityTrack: opacity,
    });
  }

  const scene = new Scene(sceneWidth, sceneHeight, frameWidth, frameHeight);
  scene.cameraEnabled = cameraObj.enabled === true;
  scene.frameCenter = {
    x: asNumber(frameCenter.x, "sizes.frameCenter.x"),
    y: asNumber(frameCenter.y, "sizes.frameCenter.y"),
  };
  // Restore the artistic camera tracks when present (empty otherwise — the
  // same default state a freshly created Scene has).
  if (cameraTrack) scene.cameraTrack = cameraTrack;
  if (cameraZoomTrack) scene.cameraZoomTrack = cameraZoomTrack;

  return { scene, cameraZoom, duration, images };
}

// Read a File chosen by the user and produce the restored state. Throws
// ProjectLoadError with a readable message on any structural problem.
export async function loadProjectFromFile(file: File): Promise<LoadedProject> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    fail("Could not read the selected file.");
  }
  return deserializeProject(text);
}
