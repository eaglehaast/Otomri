// Cutout Animation technique: Frames panel (Animation mode).
// Lists the frame sequence of the currently selected object: thumbnails,
// per-frame duration (ms), individual X/Y offsets, reordering by dragging
// rows and deletion. Pure view over the shared scene state via callbacks.

import type { PlacedImage } from "./images";
import type { FrameSequence } from "./frames";
import { sequenceDurationMs } from "./frames";

export interface FramesPanel {
  element: HTMLElement;
  // Rebuild the list from the selected object's sequence (null hides details).
  refresh: (images: PlacedImage[], selectedId: number | null) => void;
}

export function createFramesPanel(options: {
  onAddFrame: () => void;
  onSetDuration: (frameIndex: number, ms: number) => void;
  onSetOffset: (frameIndex: number, axis: "x" | "y", value: number) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (frameIndex: number) => void;
  onToggleLoop: () => void;
}): FramesPanel {
  const root = document.createElement("aside");
  root.className = "layers-panel frames-panel";

  const heading = document.createElement("h3");
  heading.className = "layers-heading";
  heading.textContent = "Frames";

  const hint = document.createElement("p");
  hint.className = "frames-hint";
  hint.textContent = "Select an object in Layers to edit its frames.";

  const loopRow = document.createElement("label");
  loopRow.className = "frames-loop";
  const loopCheckbox = document.createElement("input");
  loopCheckbox.type = "checkbox";
  const loopLabel = document.createElement("span");
  loopLabel.textContent = "Loop sequence";
  loopCheckbox.addEventListener("change", () => options.onToggleLoop());
  loopRow.append(loopCheckbox, loopLabel);

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "frames-add-button";
  addButton.textContent = "Add Frame";
  addButton.addEventListener("click", () => options.onAddFrame());

  const list = document.createElement("ul");
  list.className = "layers-list frames-list";

  const info = document.createElement("p");
  info.className = "frames-info";

  root.append(heading, hint, loopRow, addButton, list, info);

  let dragFromIndex: number | null = null;

  const clearDropMarks = () => {
    for (const li of Array.from(list.children)) {
      (li as HTMLElement).classList.remove("drop-above", "drop-below");
    }
  };

  const buildRow = (seq: FrameSequence, index: number): HTMLLIElement => {
    const frame = seq.frames[index];
    const li = document.createElement("li");
    li.className = "layer-row frame-row";
    li.draggable = true;
    li.dataset.index = String(index);

    const thumb = document.createElement("canvas");
    thumb.className = "layer-thumb";
    thumb.width = 40;
    thumb.height = 40;
    const tctx = thumb.getContext("2d");
    if (tctx) {
      const s = Math.min(
        40 / frame.source.naturalWidth,
        40 / frame.source.naturalHeight,
        1
      );
      const w = frame.source.naturalWidth * s;
      const h = frame.source.naturalHeight * s;
      tctx.drawImage(frame.source.element, (40 - w) / 2, (40 - h) / 2, w, h);
    }

    const num = document.createElement("span");
    num.className = "frame-num";
    num.textContent = String(index + 1);

    const durWrap = document.createElement("label");
    durWrap.className = "frame-field";
    const durInput = document.createElement("input");
    durInput.type = "number";
    durInput.className = "frame-duration";
    durInput.min = "1";
    durInput.step = "10";
    durInput.value = String(frame.durationMs);
    durInput.title = "Duration (ms)";
    durInput.addEventListener("change", () => {
      const v = parseInt(durInput.value, 10);
      if (!Number.isFinite(v) || v <= 0) {
        durInput.value = String(frame.durationMs);
        return;
      }
      options.onSetDuration(index, v);
    });
    const durUnit = document.createElement("span");
    durUnit.textContent = "ms";
    durWrap.append(durInput, durUnit);

    const makeAxisInput = (axis: "x" | "y"): HTMLInputElement => {
      const input = document.createElement("input");
      input.type = "number";
      input.className = "frame-offset";
      input.step = "10";
      input.value = String(axis === "x" ? frame.offsetX : frame.offsetY);
      input.title = `Offset ${axis.toUpperCase()} (scene units)`;
      input.addEventListener("change", () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) {
          input.value = "0";
          options.onSetOffset(index, axis, 0);
          return;
        }
        options.onSetOffset(index, axis, v);
      });
      return input;
    };

    const offWrap = document.createElement("span");
    offWrap.className = "frame-fields";
    const xLabel = document.createElement("label");
    xLabel.className = "frame-field";
    const xPrefix = document.createElement("span");
    xPrefix.textContent = "X";
    xLabel.append(xPrefix, makeAxisInput("x"));
    const yLabel = document.createElement("label");
    yLabel.className = "frame-field";
    const yPrefix = document.createElement("span");
    yPrefix.textContent = "Y";
    yLabel.append(yPrefix, makeAxisInput("y"));
    offWrap.append(xLabel, yLabel);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    removeButton.title = "Remove frame";
    removeButton.disabled = seq.frames.length <= 1;
    removeButton.addEventListener("click", () => options.onRemove(index));

    li.append(thumb, num, durWrap, offWrap, removeButton);

    li.addEventListener("dragstart", (e) => {
      dragFromIndex = index;
      li.classList.add("dragging");
      e.dataTransfer?.setData("text/plain", String(index));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
    });

    li.addEventListener("dragend", () => {
      dragFromIndex = null;
      li.classList.remove("dragging");
      clearDropMarks();
    });

    li.addEventListener("dragover", (e) => {
      if (dragFromIndex === null || dragFromIndex === index) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      clearDropMarks();
      const rect = li.getBoundingClientRect();
      li.classList.add(e.clientY < rect.top + rect.height / 2 ? "drop-above" : "drop-below");
    });

    li.addEventListener("dragleave", () => {
      li.classList.remove("drop-above", "drop-below");
    });

    li.addEventListener("drop", (e) => {
      e.preventDefault();
      if (dragFromIndex === null || dragFromIndex === index) return;
      const rect = li.getBoundingClientRect();
      const insertBefore = e.clientY < rect.top + rect.height / 2;
      const to = insertBefore ? index : index + 1;
      options.onReorder(dragFromIndex, to > dragFromIndex ? to - 1 : to);
      dragFromIndex = null;
      clearDropMarks();
    });

    return li;
  };

  const refresh = (images: PlacedImage[], selectedId: number | null) => {
    const img = images.find((i) => i.id === selectedId) ?? null;
    const editable = img !== null;
    hint.style.display = editable ? "none" : "";
    loopRow.style.display = editable ? "" : "none";
    addButton.style.display = editable ? "" : "none";
    list.style.display = editable ? "" : "none";
    info.style.display = editable ? "" : "none";
    if (!img) {
      list.innerHTML = "";
      return;
    }
    loopCheckbox.checked = img.anim.loop;
    list.innerHTML = "";
    // Top of the list = first frame of the sequence.
    for (let i = 0; i < img.anim.frames.length; i++) {
      list.append(buildRow(img.anim, i));
    }
    info.textContent = `${img.anim.frames.length} frame(s) · ${sequenceDurationMs(
      img.anim
    )} ms cycle`;
  };

  return { element: root, refresh };
}
