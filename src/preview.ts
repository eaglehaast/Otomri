import { localize } from "./language";
// Clean animation preview (Preview mode) — a modal overlay over the workspace.
// It is a pure view: no second scene model, no second animation mechanism.
// The caller supplies the shared Scene / Camera / Timeline / placed images and
// draws the frame content through renderWorkspacePreview (renderer.ts), which
// reuses renderScene with all editor chrome disabled and everything outside the
// camera frame clipped away. Playback uses the existing wall-clock Timeline and
// the existing TimelineUI transport (Play / Pause / Stop / Loop / seek); the
// duration editor is hidden because changing it would alter project data —
// entering and leaving the preview never modifies the composition.

import type { Scene } from "./scene";
import type { Camera } from "./camera";
import type { Timeline } from "./timeline";
import type { PlacedImage } from "./images";
import { createTimelineUI } from "./timeline-ui";
import { renderWorkspacePreview } from "./renderer";

export interface PreviewOptions {
  getScene: () => Scene; // live reference: loading a project mid-session applies here too
  camera: Camera;
  timeline: Timeline; // shared clock — the same one the editor animates with
  images: PlacedImage[]; // the very same objects the editor renders
  onClose: () => void;
}

export interface PreviewHandle {
  element: HTMLElement;
  destroy: () => void;
}

export function openFramePreview(options: PreviewOptions): PreviewHandle {
  const root = document.createElement("div");
  root.className = "preview-overlay";

  const bar = document.createElement("div");
  bar.className = "preview-bar";

  const label = document.createElement("span");
  label.className = "preview-label";
  localize(label, "textContent", "Preview");

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "preview-close-button";
  localize(closeButton, "textContent", "Exit Preview");

  bar.append(label, closeButton);

  const stage = document.createElement("div");
  stage.className = "preview-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "preview-canvas";
  stage.append(canvas);

  // Transport strip: reuse the existing timeline UI over the shared Timeline,
  // so playback in the preview is literally the same mechanism as in Animation
  // mode (same clock, same tick loop driven by requestAnimationFrame below).
  const timelineUI = createTimelineUI(options.timeline);
  timelineUI.element.classList.add("preview-timeline");
  const durationWrap = timelineUI.element.querySelector<HTMLElement>(".timeline-duration");
  if (durationWrap) durationWrap.style.display = "none"; // read-only in preview

  root.append(bar, stage, timelineUI.element);

  const ctx = canvas.getContext("2d");

  let raf = 0;
  let destroyed = false;

  // Draw the current frame of the shared clock, preserving frame proportions.
  const draw = () => {
    if (!ctx || destroyed) return;
    const rect = stage.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    renderWorkspacePreview(
      ctx,
      options.getScene(),
      options.camera,
      options.images,
      w,
      h,
      options.timeline.currentTime,
      true // keyframes apply while previewing, exactly like Animation mode
    );
  };

  const requestDraw = () => {
    if (raf || destroyed) return;
    raf = requestAnimationFrame(step);
  };

  // Single rAF loop advancing the shared timeline — same pattern as the
  // editor's drawFrame, so the preview plays at the identical speed.
  const step = (now: number) => {
    raf = 0;
    options.timeline.tick(now);
    draw();
    if (options.timeline.playing) raf = requestAnimationFrame(step);
  };

  const unsubscribe = options.timeline.subscribe(requestDraw);

  closeButton.addEventListener("click", () => options.onClose());

  // Esc exits the preview without touching the composition.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") options.onClose();
  };
  window.addEventListener("keydown", onKeyDown);

  const resizeObserver = new ResizeObserver(requestDraw);
  resizeObserver.observe(stage);

  requestDraw();

  return {
    element: root,
    destroy: () => {
      destroyed = true;
      unsubscribe();
      timelineUI.destroy();
      resizeObserver.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      if (raf) cancelAnimationFrame(raf);
    },
  };
}
