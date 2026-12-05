// Cutout Animation technique: generic keyframe tracks animated over the
// shared scene clock. One mechanism for every numeric property: position
// (x/y in scene coordinates, absolute), rotation (degrees) and scale
// (percent of the object's base size). The object's own base parameters are
// never modified by playback; values at time t are computed purely from the
// shared clock — no separate timers.

import type { Vec2 } from "./scene";
import type { PlacedImage } from "./images";
import { renderOrigin } from "./render";

export interface Keyframe {
  id: number;
  time: number; // seconds on the shared timeline
  x: number; // absolute scene coordinates
  y: number;
}

export interface PositionTrack {
  keyframes: Keyframe[]; // kept sorted by time
  loop: boolean; // cyclic playback of this track (independent per track)
}

// Rotation keyframe: angle in degrees around the object's pivot. An entirely
// independent track — shares only the interpolation machinery below.
export interface RotationKey {
  id: number;
  time: number; // seconds on the shared timeline
  value: number; // degrees
}

export interface RotationTrack {
  keys: RotationKey[]; // kept sorted by time
  loop: boolean; // cyclic playback of this track (independent per track)
}

// Scale keyframe: percent of the object's base display size (100 = no change).
// An entirely independent track — shares only the interpolation machinery.
export interface ScaleKey {
  id: number;
  time: number; // seconds on the shared timeline
  value: number; // percent
}

export interface ScaleTrack {
  keys: ScaleKey[]; // kept sorted by time
  loop: boolean; // cyclic playback of this track (independent per track)
}

// Opacity keyframe: percent of full visibility (100 = opaque, 0 = invisible).
// An entirely independent track — shares only the interpolation machinery.
export interface OpacityKey {
  id: number;
  time: number; // seconds on the shared timeline
  value: number; // percent
}

export interface OpacityTrack {
  keys: OpacityKey[]; // kept sorted by time
  loop: boolean; // cyclic playback of this track (independent per track)
}

let keyframeSeq = 1;
export function nextKeyframeId(): number {
  return keyframeSeq++;
}

export function createTrack(): PositionTrack {
  return { keyframes: [], loop: false };
}

export function createRotationTrack(): RotationTrack {
  return { keys: [], loop: false };
}

export function createScaleTrack(): ScaleTrack {
  return { keys: [], loop: false };
}

export function createOpacityTrack(): OpacityTrack {
  return { keys: [], loop: false };
}

export function hasKeys(track: PositionTrack | null): boolean {
  return track !== null && track.keyframes.length > 0;
}

// --- Generic single-track interpolation (shared by all properties) --------
// Before the first / after the last key -> hold. Between two keys -> linear.
function interpolate<T extends { time: number }>(keys: T[], t: number, value: (k: T) => number): number {
  if (t <= keys[0].time) return value(keys[0]);
  const last = keys[keys.length - 1];
  if (t >= last.time) return value(last);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = b.time - a.time;
      const f = span > 0 ? (t - a.time) / span : 0;
      return value(a) + (value(b) - value(a)) * f;
    }
  }
  return value(last);
}

// Cyclic playback over the same interpolation machinery: when the track loops,
// scene time is folded into [firstKey, lastKey] — the track's own cycle length,
// independent per track — and interpolated there. Before the first key the
// first key's value is held; with fewer than two keys nothing can repeat, so
// the value stays constant (previous behavior). No separate timers: t always
// comes from the shared scene clock.
function sampleTrack<T extends { time: number }>(
  keys: T[],
  loop: boolean,
  t: number,
  value: (k: T) => number
): number {
  if (!loop || keys.length < 2) return interpolate(keys, t, value);
  const first = keys[0].time;
  const last = keys[keys.length - 1].time;
  const span = last - first;
  if (span <= 0) return value(keys[0]);
  if (t <= first) return value(keys[0]); // before the cycle: hold the first key
  const phase = first + ((t - first) % span);
  return interpolate(keys, phase, value);
}

// Insert or update an entry at the given time, keeping the list sorted.
function upsertKey<T extends { id: number; time: number }>(
  keys: T[],
  time: number,
  make: () => T,
  apply: (existing: T) => void
): T {
  const existing = keys.find((k) => Math.abs(k.time - time) < 1e-6);
  if (existing) {
    apply(existing);
    return existing;
  }
  const key = make();
  keys.push(key);
  keys.sort((a, b) => a.time - b.time);
  return key;
}

// Effective position of an object at scene time t (seconds).
// No keys -> base position. Hold outside the key range, linear between keys.
// With track.loop the key range repeats cyclically over the shared clock.
export function positionAtTime(img: PlacedImage, t: number): Vec2 {
  const track = img.track;
  const keys = track?.keyframes;
  if (!keys || keys.length === 0) return { x: img.pos.x, y: img.pos.y };
  return {
    x: sampleTrack(keys, track.loop, t, (k) => k.x),
    y: sampleTrack(keys, track.loop, t, (k) => k.y),
  };
}

// Insert or update a key at the given time with the object's currently
// displayed position (interpolated from existing keys + active frame offset),
// so adding a key between existing ones never teleports the object.
export function addKeyframe(
  track: PositionTrack,
  img: PlacedImage,
  time: number
): Keyframe {
  const o = renderOrigin(img, time, true);
  return upsertKey(
    track.keyframes,
    time,
    () => ({ id: nextKeyframeId(), time, x: o.x, y: o.y }),
    (existing) => {
      existing.x = o.x;
      existing.y = o.y;
    }
  );
}

// Move a key in time, keeping the list sorted. Clamped to [0, duration].
export function moveKeyframeToTime(
  track: PositionTrack,
  key: Keyframe,
  time: number,
  duration: number
): void {
  key.time = Math.min(Math.max(0, time), duration);
  track.keyframes.sort((a, b) => a.time - b.time);
}

export function removeKeyframe(track: PositionTrack, keyId: number): void {
  const idx = track.keyframes.findIndex((k) => k.id === keyId);
  if (idx !== -1) track.keyframes.splice(idx, 1);
}

// --- Rotation track (same mechanism, independent data) --------------------

// Effective rotation angle (degrees) at scene time t.
// No keys -> the object's static rotation parameter. Hold outside the key
// range, linear interpolation between keys; with track.loop the key range
// repeats cyclically over the shared clock.
export function rotationAtTime(img: PlacedImage, t: number): number {
  const track = img.rotTrack;
  const keys = track?.keys;
  if (!keys || keys.length === 0) return img.rotation;
  return sampleTrack(keys, track.loop, t, (k) => k.value);
}

// Insert or update a rotation key at the given time with the object's
// currently displayed angle, so adding a key between existing ones never
// changes the visual state.
export function addRotationKeyframe(
  track: RotationTrack,
  img: PlacedImage,
  time: number
): RotationKey {
  const value = rotationAtTime(img, time);
  return upsertKey(
    track.keys,
    time,
    () => ({ id: nextKeyframeId(), time, value }),
    (existing) => {
      existing.value = value;
    }
  );
}

export function moveRotationKeyToTime(
  track: RotationTrack,
  key: RotationKey,
  time: number,
  duration: number
): void {
  key.time = Math.min(Math.max(0, time), duration);
  track.keys.sort((a, b) => a.time - b.time);
}

export function removeRotationKeyframe(track: RotationTrack, keyId: number): void {
  const idx = track.keys.findIndex((k) => k.id === keyId);
  if (idx !== -1) track.keys.splice(idx, 1);
}

// --- Scale track (same mechanism, independent data) ------------------------

// Effective display scale (percent of base size) at scene time t.
// No keys -> 100%. Hold outside the key range, linear interpolation between
// keys; with track.loop the key range repeats cyclically over the shared
// clock. The object's base width/height are never modified by playback.
export function scaleAtTime(img: PlacedImage, t: number): number {
  const track = img.scaleTrack;
  const keys = track?.keys;
  if (!keys || keys.length === 0) return 100;
  return sampleTrack(keys, track.loop, t, (k) => k.value);
}

// Insert or update a scale key at the given time with the object's currently
// displayed scale, so adding a key between existing ones never changes the
// visual state.
export function addScaleKeyframe(
  track: ScaleTrack,
  img: PlacedImage,
  time: number
): ScaleKey {
  const value = scaleAtTime(img, time);
  return upsertKey(
    track.keys,
    time,
    () => ({ id: nextKeyframeId(), time, value }),
    (existing) => {
      existing.value = value;
    }
  );
}

export function moveScaleKeyToTime(
  track: ScaleTrack,
  key: ScaleKey,
  time: number,
  duration: number
): void {
  key.time = Math.min(Math.max(0, time), duration);
  track.keys.sort((a, b) => a.time - b.time);
}

export function removeScaleKeyframe(track: ScaleTrack, keyId: number): void {
  const idx = track.keys.findIndex((k) => k.id === keyId);
  if (idx !== -1) track.keys.splice(idx, 1);
}

// --- Opacity track (same mechanism, independent data) ----------------------

// Effective opacity (percent, 0..100) at scene time t.
// No keys -> the object's static opacity parameter. Hold outside the key
// range, linear interpolation between keys; with track.loop the key range
// repeats cyclically over the shared clock. Playback never modifies the base
// img.opacity value — it is only the fallback when no keys exist.
export function opacityAtTime(img: PlacedImage, t: number): number {
  const track = img.opacityTrack;
  const keys = track?.keys;
  if (!keys || keys.length === 0) return img.opacity;
  return sampleTrack(keys, track.loop, t, (k) => k.value);
}

// Insert or update an opacity key at the given time with the object's
// currently displayed opacity, so adding a key between existing ones never
// changes the visual state.
export function addOpacityKeyframe(
  track: OpacityTrack,
  img: PlacedImage,
  time: number
): OpacityKey {
  const value = opacityAtTime(img, time);
  return upsertKey(
    track.keys,
    time,
    () => ({ id: nextKeyframeId(), time, value }),
    (existing) => {
      existing.value = value;
    }
  );
}

export function moveOpacityKeyToTime(
  track: OpacityTrack,
  key: OpacityKey,
  time: number,
  duration: number
): void {
  key.time = Math.min(Math.max(0, time), duration);
  track.keys.sort((a, b) => a.time - b.time);
}

export function removeOpacityKeyframe(track: OpacityTrack, keyId: number): void {
  const idx = track.keys.findIndex((k) => k.id === keyId);
  if (idx !== -1) track.keys.splice(idx, 1);
}

// --- Camera tracks (same mechanism, scene-level independent data) ------------
// Artistic camera motion lives in two keyframe tracks attached to the scene,
// not to any object:
//  * position track: Keyframe uses its x/y fields as the frame center in scene
//    coordinates (the composition target), reusing PositionTrack as-is;
//  * zoom track: percent of the base fit scale (100 = the whole scene fits the
//    viewport / frame fills the preview canvas). It is an entirely independent
//    track — shares only the interpolation machinery above.
// These tracks drive the composition only. Editor workspace navigation (the
// fitted view transform produced by Camera.fit) never reads them, so zooming
// or panning the workspace does not change the frame composition, and camera
// keys never move the user's viewport. No rotation / extra effects yet.

// Effective frame-center X (scene units) of a camera position track at time t.
// Fallback holds the base value when the track has no keys.
export function cameraCenterAtTime(
  track: PositionTrack | null,
  base: Vec2,
  t: number
): Vec2 {
  const keys = track?.keyframes;
  if (!keys || keys.length === 0) return { x: base.x, y: base.y };
  return {
    x: sampleTrack(keys, track.loop, t, (k) => k.x),
    y: sampleTrack(keys, track.loop, t, (k) => k.y),
  };
}

// Effective camera zoom (percent of the base fit scale) at scene time t.
// No keys -> 100%. Hold outside the key range, linear interpolation between
// keys; with track.loop the key range repeats cyclically over the shared clock.
export function cameraZoomAtTime(track: ScaleTrack | null, t: number): number {
  const keys = track?.keys;
  if (!keys || keys.length === 0) return 100;
  return sampleTrack(keys, track.loop, t, (k) => k.value);
}

// Insert or update a camera position key at the given time with the frame
// center currently displayed (interpolated from existing keys), so adding a
// key between existing ones never teleports the composition.
export function addCameraPositionKeyframe(
  track: PositionTrack,
  base: Vec2,
  time: number
): Keyframe {
  const c = cameraCenterAtTime(track, base, time);
  return upsertKey(
    track.keyframes,
    time,
    () => ({ id: nextKeyframeId(), time, x: c.x, y: c.y }),
    (existing) => {
      existing.x = c.x;
      existing.y = c.y;
    }
  );
}

export function moveCameraPositionKeyToTime(
  track: PositionTrack,
  key: Keyframe,
  time: number,
  duration: number
): void {
  moveKeyframeToTime(track, key, time, duration);
}

export function removeCameraPositionKeyframe(track: PositionTrack, keyId: number): void {
  removeKeyframe(track, keyId);
}

// Insert or update a camera zoom key at the given time with the currently
// displayed zoom percent, so adding a key between existing ones never changes
// the visual state.
export function addCameraZoomKeyframe(
  track: ScaleTrack,
  time: number
): ScaleKey {
  const value = cameraZoomAtTime(track, time);
  return upsertKey(
    track.keys,
    time,
    () => ({ id: nextKeyframeId(), time, value }),
    (existing) => {
      existing.value = value;
    }
  );
}

export function moveCameraZoomKeyToTime(
  track: ScaleTrack,
  key: ScaleKey,
  time: number,
  duration: number
): void {
  moveScaleKeyToTime(track, key, time, duration);
}

export function removeCameraZoomKeyframe(track: ScaleTrack, keyId: number): void {
  removeScaleKeyframe(track, keyId);
}
