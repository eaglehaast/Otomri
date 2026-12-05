import { localize } from "./language";
// Cutout Animation technique: Layers panel.
// Lists placed images (top of the list = frontmost), allows selection and
// reordering by dragging rows. Keeps itself in sync with the scene state via
// the callbacks provided by the workspace.

import type { PlacedImage } from "./images";

export interface LayersPanel {
  element: HTMLElement;
  // Rebuild the row list from the current image order.
  refresh: (images: PlacedImage[], selectedId: number | null, expandedId: number | null,
    editable: boolean, checkedIds: ReadonlySet<number>, playing: boolean) => void;
}

export function createLayersPanel(options: {
  onSelect: (id: number) => void;
  onToggleFrames: (id: number) => void;
  onTogglePlaybackGroup: (id: number, checked: boolean) => void;
  onPlay: () => void;
  onPause: () => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onSetRotation: (degrees: number) => void;
  onSetOpacity: (percent: number) => void;
}): LayersPanel {
  const root = document.createElement("aside");
  root.className = "layers-panel";

  const heading = document.createElement("h3");
  heading.className = "layers-heading";
  localize(heading, "textContent", "Layers");

  const list = document.createElement("ul");
  list.className = "layers-list";

  // Rotation property editor for the selected object (Scene mode only).
  const props = document.createElement("div");
  props.className = "layer-props";

  const rotLabel = document.createElement("label");
  rotLabel.className = "prop-label";
  localize(rotLabel, "textContent", "Rotation");

  const rotInput = document.createElement("input");
  rotInput.type = "number";
  rotInput.className = "rotation-input";
  rotInput.step = "1";
  localize(rotInput, "title", "Rotation angle in degrees");
  rotInput.disabled = true;

  const resetRot = document.createElement("button");
  resetRot.type = "button";
  resetRot.className = "rotation-reset";
  resetRot.textContent = "0°";
  localize(resetRot, "title", "Reset rotation");
  resetRot.disabled = true;

  rotInput.addEventListener("change", () => {
    options.onSetRotation(Number(rotInput.value) || 0);
  });
  rotInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") rotInput.blur();
  });
  resetRot.addEventListener("click", () => options.onSetRotation(0));

  // Opacity property editor for the selected object (Scene mode only).
  // Base parameter: 0..100 percent, default 100. Independent of keyframes —
  // in Animation mode the opacity track overrides it while animating.
  const opLabel = document.createElement("label");
  opLabel.className = "prop-label";
  localize(opLabel, "textContent", "Opacity");

  const opInput = document.createElement("input");
  opInput.type = "number";
  opInput.className = "rotation-input opacity-input";
  opInput.min = "0";
  opInput.max = "100";
  opInput.step = "1";
  localize(opInput, "title", "Opacity in percent (0..100)");
  opInput.disabled = true;

  const resetOp = document.createElement("button");
  resetOp.type = "button";
  resetOp.className = "rotation-reset";
  resetOp.textContent = "100%";
  localize(resetOp, "title", "Reset opacity to 100%");
  resetOp.disabled = true;

  const clampPercent = (v: number): number => Math.min(Math.max(v, 0), 100);

  opInput.addEventListener("change", () => {
    const v = parseFloat(opInput.value);
    if (!Number.isFinite(v)) {
      opInput.value = "100";
      options.onSetOpacity(100);
      return;
    }
    options.onSetOpacity(clampPercent(v));
  });
  opInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") opInput.blur();
  });
  resetOp.addEventListener("click", () => options.onSetOpacity(100));

  props.append(rotLabel, rotInput, resetRot, opLabel, opInput, resetOp);
  const playback = document.createElement("div");
  playback.className = "layer-playback";
  const play = document.createElement("button");
  const pause = document.createElement("button");
  play.type = pause.type = "button";
  localize(play, "textContent", "Play");
  localize(pause, "textContent", "Pause");
  localize(play, "title", "Play checked groups or the selected group");
  play.addEventListener("click", options.onPlay);
  pause.addEventListener("click", options.onPause);
  playback.append(play, pause);
  root.append(heading, playback, list, props);

  let dragFromIndex: number | null = null;

  const clearDropMarks = () => {
    for (const li of Array.from(list.children)) {
      (li as HTMLElement).classList.remove("drop-above", "drop-below");
    }
  };

  const buildRow = (img: PlacedImage, index: number, expanded: boolean,
    editable: boolean, checked: boolean): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row";
    li.draggable = true;
    li.dataset.index = String(index);

    const thumb = document.createElement("canvas");
    thumb.className = "layer-thumb";
    thumb.width = 40;
    thumb.height = 40;
    const tctx = thumb.getContext("2d");
    if (tctx) {
      // Fit thumbnail into 40x40 preserving aspect ratio.
      const s = Math.min(40 / img.source.naturalWidth, 40 / img.source.naturalHeight, 1);
      const w = img.source.naturalWidth * s;
      const h = img.source.naturalHeight * s;
      tctx.drawImage(img.source.element, (40 - w) / 2, (40 - h) / 2, w, h);
    }

    const name = document.createElement("button");
    name.type = "button";
    name.className = "layer-name";
    name.textContent = img.name || img.source.name;
    name.title = name.textContent;

    li.append(thumb, name);

    li.addEventListener("click", () => options.onSelect(img.id));
    if (editable) {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = checked;
      checkbox.disabled = img.anim.frames.length < 2;
      localize(checkbox, "aria-label", "Include in playback: {0}", name.textContent);
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", () => options.onTogglePlaybackGroup(img.id, checkbox.checked));
      li.prepend(checkbox);
      const frames = document.createElement("button");
      frames.type = "button";
      frames.className = "layer-frame-button";
      localize(frames, "textContent", "Frames ({0})", img.anim.frames.length);
      frames.setAttribute("aria-expanded", String(expanded));
      frames.addEventListener("click", (event) => {
        event.stopPropagation();
        options.onToggleFrames(img.id);
      });
      li.append(frames);
    }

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
      // Convert list row positions to scene-array indices (list is reversed).
      const total = list.children.length;
      const from = total - 1 - dragFromIndex;
      const targetRow = insertBefore ? index : index + 1;
      const to = targetRow > dragFromIndex ? total - targetRow : total - 1 - targetRow;
      options.onReorder(from, to);
      dragFromIndex = null;
      clearDropMarks();
    });

    return li;
  };

  const refresh: LayersPanel["refresh"] = (images, selectedId, expandedId, editable, checkedIds, playing) => {
    playback.hidden = !editable;
    play.disabled = playing || !images.some((img) =>
      img.anim.frames.length > 1 && (checkedIds.has(img.id) || img.id === selectedId));
    pause.disabled = !playing;
    list.innerHTML = "";
    // Top of the list corresponds to the frontmost image (last in array).
    for (let i = images.length - 1; i >= 0; i--) {
      const img = images[i];
      const li = buildRow(img, images.length - 1 - i, img.id === expandedId, editable, checkedIds.has(img.id));
      if (images[i].id === selectedId) li.classList.add("selected");
      list.append(li);
    }
    // Rotation editor reflects the selection (disabled when nothing is picked).
    // Never write back while the user is typing into the field.
    const sel = editable ? images.find((img) => img.id === selectedId) ?? null : null;
    rotInput.disabled = !sel;
    resetRot.disabled = !sel;
    if (document.activeElement !== rotInput) {
      rotInput.value = sel ? String(Math.round(sel.rotation)) : "0";
    }
    // Opacity editor: same rule as rotation (Scene-mode base parameter).
    opInput.disabled = !sel;
    resetOp.disabled = !sel;
    if (document.activeElement !== opInput) {
      opInput.value = sel ? String(Math.round(sel.opacity)) : "100";
    }
  };

  return { element: root, refresh };
}
