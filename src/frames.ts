// Cutout Animation technique: per-object frame sequences (sprite-style animation).
// A sequence is attached to a PlacedImage and shares its position, display size
// and layer order. Frame state at time t is computed purely from the shared
// scene clock — no separate timers.

import type { ImageSource } from "./images";

export const DEFAULT_FRAME_DURATION_MS = 150;

export interface AnimFrame {
  id: number;
  source: ImageSource; // original file is never modified
  durationMs: number;
  offsetX: number; // scene units, relative to the object's position
  offsetY: number;
}

export interface FrameSequence {
  frames: AnimFrame[];
  loop: boolean; // cyclic playback of this sequence (independent of timeline loop)
}

let frameSeq = 1;
export function nextFrameId(): number {
  return frameSeq++;
}

export function makeFrame(
  source: ImageSource,
  durationMs: number = DEFAULT_FRAME_DURATION_MS,
  offsetX = 0,
  offsetY = 0
): AnimFrame {
  return { id: nextFrameId(), source, durationMs, offsetX, offsetY };
}

export function createSequence(firstFrame: AnimFrame): FrameSequence {
  return { frames: [firstFrame], loop: true };
}

export function sequenceDurationMs(seq: FrameSequence): number {
  return seq.frames.reduce((sum, f) => sum + f.durationMs, 0);
}

// Index of the frame active at scene time t (seconds). Objects without an
// animation stay on their single first frame; sequences shorter than the
// timeline hold their last frame unless the sequence itself loops.
export function frameAtTime(seq: FrameSequence, t: number): AnimFrame | null {
  if (seq.frames.length === 0) return null;
  if (seq.frames.length === 1) return seq.frames[0];
  const total = sequenceDurationMs(seq);
  if (total <= 0) return seq.frames[0];
  let ms = t * 1000;
  if (seq.loop) {
    ms %= total;
  } else if (ms >= total) {
    ms = total - 1e-6; // clamp: hold the last frame
  }
  for (const frame of seq.frames) {
    if (ms < frame.durationMs) return frame;
    ms -= frame.durationMs;
  }
  return seq.frames[seq.frames.length - 1];
}

export function moveFrame(seq: FrameSequence, from: number, to: number): void {
  if (from < 0 || from >= seq.frames.length) return;
  to = Math.max(0, Math.min(to, seq.frames.length - 1));
  const [frame] = seq.frames.splice(from, 1);
  seq.frames.splice(to, 0, frame);
}

export function removeFrame(seq: FrameSequence, index: number): void {
  seq.frames.splice(index, 1);
}
