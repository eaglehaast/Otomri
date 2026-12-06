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
}): LayersPanel {
  const root = document.createElement("aside");
  root.className = "layers-panel";

  const heading = document.createElement("h3");
  heading.className = "layers-heading";
  localize(heading, "textContent", "Layers");

  const list = document.createElement("ul");
  list.className = "layers-list";

  const playback = document.createElement("button");
  playback.type = "button";
  playback.className = "layer-playback";
  playback.addEventListener("click", () => {
    if (playback.dataset.playing === "true") options.onPause();
    else options.onPlay();
  });
  root.append(heading, playback, list);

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
      localize(checkbox, "aria-label", "Select group: {0}", name.textContent);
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
    playback.disabled = !playing && !images.some((img) =>
      img.anim.frames.length > 1 && (checkedIds.size ? checkedIds.has(img.id) : img.id === selectedId));
    playback.dataset.playing = String(playing);
    localize(playback, "aria-label", playing ? "Pause" : "Play");
    localize(playback, "title", playing ? "Pause" : "Play checked groups or the selected group");
    list.innerHTML = "";
    // Top of the list corresponds to the frontmost image (last in array).
    for (let i = images.length - 1; i >= 0; i--) {
      const img = images[i];
      const li = buildRow(img, images.length - 1 - i, img.id === expandedId, editable, checkedIds.has(img.id));
      if (images[i].id === selectedId) li.classList.add("selected");
      list.append(li);
    }
  };

  return { element: root, refresh };
}
