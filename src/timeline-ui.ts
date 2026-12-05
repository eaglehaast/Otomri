import { localize } from "./language";
// Timeline UI strip (bottom of the workspace in Animation mode).
// Pure view over the independent Timeline model; no scene logic here.

import { Timeline } from "./timeline";

const formatTime = (t: number): string => {
  const total = Math.round(t * 100);
  const s = Math.floor(total / 100);
  const cs = total % 100;
  return `${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}s`;
};

export interface TimelineUIOptions {
  // Optional strip rendered inside the track (e.g. keyframe markers of the
  // selected object). The UI owns its DOM and refreshes it on every tick, so
  // callers only need to update the data before calling refresh().
  buildTrackContent?: () => HTMLElement;
  // Horizontal pointer position over a track element mapped to seconds.
  timeFromEvent?: (track: HTMLElement, clientX: number) => number;
  // Pointer interaction on a marker element (select / drag in time).
  onMarkerPointerDown?: (marker: HTMLElement, e: PointerEvent) => void;
}

export interface TimelineUI {
  element: HTMLElement;
  refresh: () => void;
  destroy: () => void;
}

export function createTimelineUI(
  timeline: Timeline,
  options: TimelineUIOptions = {}
): TimelineUI {
  const root = document.createElement("div");
  root.className = "timeline-panel";

  // --- Transport controls -------------------------------------------------
  const controls = document.createElement("div");
  controls.className = "timeline-controls";

  const playButton = document.createElement("button");
  playButton.type = "button";
  playButton.className = "timeline-button";
  localize(playButton, "textContent", "Play");
  playButton.addEventListener("click", () => timeline.play());

  const pauseButton = document.createElement("button");
  pauseButton.type = "button";
  pauseButton.className = "timeline-button";
  localize(pauseButton, "textContent", "Pause");
  pauseButton.addEventListener("click", () => timeline.pause());

  const stopButton = document.createElement("button");
  stopButton.type = "button";
  stopButton.className = "timeline-button";
  localize(stopButton, "textContent", "Stop");
  stopButton.addEventListener("click", () => timeline.stop());

  const loopButton = document.createElement("button");
  loopButton.type = "button";
  loopButton.className = "timeline-button toggle";
  localize(loopButton, "textContent", "Loop");
  loopButton.setAttribute("aria-pressed", "false");
  loopButton.addEventListener("click", () => timeline.setLoop(!timeline.loop));

  controls.append(playButton, pauseButton, stopButton, loopButton);

  // --- Duration editor ----------------------------------------------------
  const durationWrap = document.createElement("label");
  durationWrap.className = "timeline-duration";
  const durationLabel = document.createElement("span");
  localize(durationLabel, "textContent", "Duration");
  const durationInput = document.createElement("input");
  durationInput.type = "number";
  durationInput.min = "0.5";
  durationInput.step = "0.5";
  durationInput.value = String(timeline.duration);
  durationInput.addEventListener("change", () => {
    const v = parseFloat(durationInput.value);
    if (!Number.isFinite(v) || v <= 0) {
      durationInput.value = String(timeline.duration);
      return;
    }
    timeline.setDuration(v);
  });
  durationWrap.append(durationLabel, durationInput);

  // --- Track with moving playhead ------------------------------------------
  const track = document.createElement("div");
  track.className = "timeline-track";

  const ruler = document.createElement("canvas");
  ruler.className = "timeline-ruler";

  const playhead = document.createElement("div");
  playhead.className = "timeline-playhead";

  // Optional content strip (keyframe markers) between ruler and playhead.
  let trackContent: HTMLElement | null = null;
  if (options.buildTrackContent) {
    trackContent = document.createElement("div");
    trackContent.className = "timeline-track-content";
  }

  const readout = document.createElement("span");
  readout.className = "timeline-readout";

  track.append(ruler);
  if (trackContent) track.append(trackContent);
  track.append(playhead);

  root.append(controls, track, durationWrap, readout);

  const seekFromEvent = (e: PointerEvent) => {
    if (options.timeFromEvent) {
      timeline.seek(options.timeFromEvent(track, e.clientX));
    } else {
      const rect = track.getBoundingClientRect();
      const frac = Math.min(Math.max(0, (e.clientX - rect.left) / rect.width), 1);
      timeline.seek(frac * timeline.duration);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    // Marker interactions (select / drag in time) are handled by the content
    // strip itself; clicking anywhere else seeks the playhead.
    const marker = options.onMarkerPointerDown
      ? (e.target as HTMLElement | null)?.closest?.("[data-key-id]")
      : null;
    if (marker && options.onMarkerPointerDown) {
      e.preventDefault();
      options.onMarkerPointerDown(marker as HTMLElement, e);
      return;
    }
    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    seekFromEvent(e);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (track.hasPointerCapture(e.pointerId)) seekFromEvent(e);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (track.hasPointerCapture(e.pointerId)) {
      track.releasePointerCapture(e.pointerId);
    }
  };
  track.addEventListener("pointerdown", onPointerDown);
  track.addEventListener("pointermove", onPointerMove);
  track.addEventListener("pointerup", onPointerUp);
  track.addEventListener("pointercancel", onPointerUp);

  const drawRuler = () => {
    const w = Math.max(1, track.clientWidth);
    const h = Math.max(1, track.clientHeight);
    const dpr = window.devicePixelRatio || 1;
    if (ruler.width !== w * dpr || ruler.height !== h * dpr) {
      ruler.width = w * dpr;
      ruler.height = h * dpr;
    }
    const ctx = ruler.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Pick a tick interval so ticks stay readable at any duration.
    const targetPx = 80;
    const rawStep = timeline.duration / Math.max(1, w / targetPx);
    const pow = 10 ** Math.floor(Math.log10(rawStep));
    const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rawStep) ?? rawStep;

    ctx.font = "10px system-ui, sans-serif";
    ctx.textBaseline = "top";
    for (let t = 0; t <= timeline.duration + 1e-6; t += step) {
      const x = Math.round((t / timeline.duration) * (w - 1)) + 0.5;
      ctx.strokeStyle = "rgba(214, 218, 225, 0.25)";
      ctx.beginPath();
      ctx.moveTo(x, h - 10);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.fillStyle = "rgba(214, 218, 225, 0.5)";
      ctx.fillText(`${parseFloat(t.toFixed(2))}s`, x + 3, 2);
    }
  };

  const refresh = () => {
    const frac = timeline.duration > 0 ? timeline.currentTime / timeline.duration : 0;
    playhead.style.left = `${frac * 100}%`;
    readout.textContent = `${formatTime(timeline.currentTime)} / ${formatTime(timeline.duration)}`;
    playButton.classList.toggle("active", timeline.playing);
    loopButton.classList.toggle("active", timeline.loop);
    loopButton.setAttribute("aria-pressed", String(timeline.loop));
    if (document.activeElement !== durationInput) {
      durationInput.value = String(parseFloat(timeline.duration.toFixed(2)));
    }
    if (trackContent && options.buildTrackContent) {
      trackContent.replaceChildren(options.buildTrackContent());
    }
    drawRuler();
  };

  const unsubscribe = timeline.subscribe(refresh);
  const ro = new ResizeObserver(drawRuler);
  ro.observe(track);
  refresh();

  return {
    element: root,
    refresh,
    destroy: () => {
      unsubscribe();
      ro.disconnect();
    },
  };
}
