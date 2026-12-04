// Cutout Animation technique: positional keyframe animation for placed objects.
// A track is attached to a PlacedImage; the object's own pos stays the base
// (Scene-mode) position and is never modified by playback. Position at time t
// is computed purely from the shared scene clock — no separate timers.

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
}

let keyframeSeq = 1;
export function nextKeyframeId(): number {
  return keyframeSeq++;
}

export function createTrack(): PositionTrack {
  return { keyframes: [] };
}

export function hasKeys(track: PositionTrack | null): boolean {
  return track !== null && track.keyframes.length > 0;
}

// Effective position of an object at scene time t (seconds).
// No keys -> base position. Before the first / after the last key -> hold.
// Between two keys -> linear interpolation along a straight segment.
export function positionAtTime(
  img: PlacedImage,
  t: number
): Vec2 {
  const keys = img.track?.keyframes;
  if (!keys || keys.length === 0) return { x: img.pos.x, y: img.pos.y };
  if (t <= keys[0].time) return { x: keys[0].x, y: keys[0].y };
  const last = keys[keys.length - 1];
  if (t >= last.time) return { x: last.x, y: last.y };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.time && t <= b.time) {
      const span = b.time - a.time;
      const f = span > 0 ? (t - a.time) / span : 0;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return { x: last.x, y: last.y };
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
  const existing = track.keyframes.find((k) => Math.abs(k.time - time) < 1e-6);
  if (existing) {
    existing.x = o.x;
    existing.y = o.y;
    return existing;
  }
  const key: Keyframe = { id: nextKeyframeId(), time, x: o.x, y: o.y };
  track.keyframes.push(key);
  track.keyframes.sort((a, b) => a.time - b.time);
  return key;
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
