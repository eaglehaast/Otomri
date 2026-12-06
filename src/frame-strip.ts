import type { AnimFrame } from "./frames";
import type { PlacedImage } from "./images";
import { localize } from "./language";

export function createFrameStrip(options: {
  onPreview: (id: number) => void;
  onAddFrames: () => void;
  onToggleLoop: () => void;
  onArrange: () => void;
  onReorder: (from: number, to: number) => void;
  onResize: (durations: ReadonlyMap<number, number>) => void;
}) {
  const panel = document.createElement("section");
  panel.className = "frame-strip";
  panel.tabIndex = -1;
  panel.hidden = true;
  const header = document.createElement("div");
  header.className = "frame-strip-header";
  const heading = document.createElement("strong");
  const zoom = document.createElement("input");
  zoom.type = "range";
  zoom.min = "0.1";
  zoom.max = "3";
  zoom.step = "0.1";
  zoom.value = "0.6";
  localize(zoom, "aria-label", "Frame timeline zoom");
  const add = document.createElement("button");
  add.type = "button";
  localize(add, "textContent", "Add Frame");
  add.addEventListener("click", options.onAddFrames);
  const repeat = document.createElement("label");
  const loop = document.createElement("input");
  loop.type = "checkbox";
  loop.addEventListener("change", options.onToggleLoop);
  const repeatText = document.createElement("span");
  localize(repeatText, "textContent", "Loop");
  repeat.append(loop, repeatText);
  const selectAll = document.createElement("button");
  selectAll.type = "button";
  selectAll.className = "frame-select-all";
  selectAll.textContent = "✓";
  localize(selectAll, "aria-label", "Select all frames");
  localize(selectAll, "title", "Select all frames");
  selectAll.addEventListener("click", () => {
    if (!group) return;
    const first = group.anim.frames[0];
    if (!first) return;
    selectAll.focus({ preventScroll: true });
    selection.clear();
    for (const frame of group.anim.frames) selection.add(frame.id);
    anchorId = first.id;
    options.onPreview(activeId ?? first.id);
  });
  const arrange = document.createElement("button");
  arrange.type = "button";
  localize(arrange, "textContent", "Arrange frames");
  arrange.addEventListener("click", options.onArrange);
  header.append(heading, add, repeat, selectAll, arrange, zoom);
  const scroll = document.createElement("div");
  scroll.className = "frame-strip-scroll";
  const track = document.createElement("div");
  track.className = "frame-strip-track";
  scroll.append(track);
  panel.append(header, scroll);

  let group: PlacedImage | null = null;
  let activeId: number | undefined;
  let anchorId: number | undefined;
  const selection = new Set<number>();
  let draggedFrame: AnimFrame | null = null;
  let dropMarker: HTMLElement | null = null;

  function clearDropMarker() {
    dropMarker?.removeAttribute("data-drop-side");
    dropMarker = null;
  }

  function dropPosition(event: DragEvent, clip: HTMLElement, frame: AnimFrame) {
    if (!group || !draggedFrame) return null;
    const from = group.anim.frames.indexOf(draggedFrame);
    const target = group.anim.frames.indexOf(frame);
    if (from < 0 || target < 0) return null;
    const bounds = clip.getBoundingClientRect();
    const after = event.clientX >= bounds.left + bounds.width / 2;
    const insertion = target + Number(after);
    const to = insertion - Number(from < insertion);
    return { from, to, after };
  }

  function select(frame: AnimFrame, event: MouseEvent) {
    if (!group) return;
    const frames = group.anim.frames;
    const anchorIndex = frames.findIndex((item) => item.id === anchorId);
    if (event.shiftKey && anchorIndex >= 0) {
      const index = frames.indexOf(frame);
      selection.clear();
      for (const item of frames.slice(Math.min(anchorIndex, index), Math.max(anchorIndex, index) + 1)) {
        selection.add(item.id);
      }
    } else {
      if (!event.metaKey && !event.ctrlKey) selection.clear();
      if (selection.has(frame.id)) selection.delete(frame.id);
      else selection.add(frame.id);
      anchorId = frame.id;
    }
    options.onPreview(frame.id);
  }

  function render(draft?: ReadonlyMap<number, number>) {
    if (!group) return;
    let start = 0;
    for (const [index, frame] of group.anim.frames.entries()) {
      const clip = track.children[index] as HTMLElement;
      const duration = draft?.get(frame.id) ?? frame.durationMs;
      clip.style.width = `${duration * Number(zoom.value)}px`;
      localize(clip.children[0] as HTMLElement, "textContent", "{0} ms", start);
      localize(clip.children[2] as HTMLElement, "textContent", "{0} ms", duration);
      clip.classList.toggle("is-active", activeId === frame.id);
      clip.classList.toggle("is-selected", selection.has(frame.id));
      clip.children[1].setAttribute("aria-pressed", String(selection.has(frame.id)));
      start += duration;
    }
    const end = track.lastElementChild as HTMLElement;
    localize(end, "textContent", "{0} ms", start);
  }

  function buildClip(frame: AnimFrame, index: number) {
    const clip = document.createElement("div");
    clip.className = "frame-clip";
    const start = document.createElement("span");
    const button = document.createElement("button");
    button.type = "button";
    button.draggable = true;
    localize(button, "aria-label", "Show frame: {0}", `${index + 1}. ${frame.source.name}`);
    button.title = frame.source.name;
    const thumb = document.createElement("canvas");
    thumb.width = thumb.height = 64;
    const fit = 64 / Math.max(frame.source.naturalWidth, frame.source.naturalHeight);
    const width = frame.source.naturalWidth * fit;
    const height = frame.source.naturalHeight * fit;
    thumb.getContext("2d")?.drawImage(frame.source.element, (64 - width) / 2, (64 - height) / 2, width, height);
    button.append(thumb);
    button.addEventListener("click", (event) => {
      button.focus({ preventScroll: true });
      select(frame, event);
    });
    button.addEventListener("dragstart", (event) => {
      draggedFrame = frame;
      clip.classList.add("is-dragging");
      event.dataTransfer?.setData("text/plain", String(frame.id));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    button.addEventListener("dragend", () => {
      draggedFrame = null;
      clip.classList.remove("is-dragging");
      clearDropMarker();
    });
    clip.addEventListener("dragover", (event) => {
      const position = dropPosition(event, clip, frame);
      clearDropMarker();
      if (!position || position.from === position.to) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      clip.dataset.dropSide = position.after ? "after" : "before";
      dropMarker = clip;
    });
    clip.addEventListener("dragleave", (event) => {
      if (dropMarker === clip && !(event.relatedTarget instanceof Node && clip.contains(event.relatedTarget))) {
        clearDropMarker();
      }
    });
    clip.addEventListener("drop", (event) => {
      const position = dropPosition(event, clip, frame);
      clearDropMarker();
      if (!position) return;
      event.preventDefault();
      draggedFrame = null;
      if (position.from !== position.to) options.onReorder(position.from, position.to);
    });
    const duration = document.createElement("span");
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "frame-clip-handle";
    localize(handle, "aria-label", "Resize frame {0}", index + 1);
    localize(handle, "title", "Resize frame {0}", index + 1);

    const initialDurations = () => new Map(group?.anim.frames.filter((item) =>
      selection.has(frame.id) ? selection.has(item.id) : item.id === frame.id
    ).map((item) => [item.id, item.durationMs]));

    const resized = (initial: ReadonlyMap<number, number>, delta: number) => {
      const change = Math.max(delta, 1 - Math.min(...initial.values()));
      return new Map([...initial].map(([id, value]) => [id, value + change]));
    };

    handle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      options.onResize(resized(initialDurations(), (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 100 : 10)));
    });

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      const initial = initialDurations();
      const pointer = event.pointerId;
      const origin = event.clientX + scroll.scrollLeft;
      const scale = Number(zoom.value);
      let draft = initial;
      handle.setPointerCapture(pointer);
      const move = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointer) return;
        draft = resized(initial, Math.round((moveEvent.clientX + scroll.scrollLeft - origin) / scale));
        render(draft);
      };
      const end = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== pointer) return;
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("lostpointercapture", end);
        if (endEvent.type === "pointerup") options.onResize(draft);
        else render();
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("lostpointercapture", end);
    });
    clip.append(start, button, duration, handle);
    return clip;
  }

  zoom.addEventListener("input", () => render());

  let frameIds: number[] = [];
  function refresh(next: PlacedImage | null, previewId?: number, arranging = false) {
    arrange.setAttribute("aria-pressed", String(arranging));
    panel.hidden = !next;
    if (next !== group) {
      frameIds = [];
      draggedFrame = null;
      clearDropMarker();
      selection.clear();
      anchorId = undefined;
      scroll.scrollLeft = 0;
    }
    group = next;
    activeId = previewId;
    if (!next) {
      frameIds = [];
      track.replaceChildren();
      return;
    }
    localize(heading, "textContent", "Frames: {0}", next.name || next.source.name);
    arrange.disabled = next.anim.frames.length < 2;
    loop.checked = next.anim.loop;
    const ids = next.anim.frames.map((frame) => frame.id);
    if (ids.length !== frameIds.length || ids.some((id, index) => id !== frameIds[index])) {
      frameIds = ids;
      for (const id of selection) if (!ids.includes(id)) selection.delete(id);
      const end = document.createElement("span");
      end.className = "frame-strip-end";
      track.replaceChildren(...next.anim.frames.map(buildClip), end);
    }
    render();
  }

  return { element: panel, refresh, selectedFrameIds: (): ReadonlySet<number> => selection };
}
