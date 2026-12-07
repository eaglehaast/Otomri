import { localize } from "./language";
// Cutout Animation technique: Layers panel.
// Lists placed images (top of the list = frontmost), allows selection and
// reordering by dragging rows. Keeps itself in sync with the scene state via
// the callbacks provided by the workspace.

import type { PlacedImage } from "./images";

export interface LayersPanel {
  element: HTMLElement;
  // Rebuild the row list from the current image order.
  refresh: (images: PlacedImage[], selectedId: number | null,
    editable: boolean, checkedIds: ReadonlySet<number>, playingIds: ReadonlySet<number> | null) => void;
}

export function createLayersPanel(options: {
  onSelect: (id: number) => void;
  onTogglePlaybackGroup: (id: number, checked: boolean) => void;
  onPlay: (id: number) => void;
  onPause: (id: number) => void;
  onAddLayer: () => void;
  onToggleBackground: () => void;
  onToggleVisibility: (id: number) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
}): LayersPanel {
  const root = document.createElement("aside");
  root.className = "layers-panel";

  localize(root, "aria-label", "Layers");

  const list = document.createElement("ul");
  list.className = "layers-list";

  const addLayer = document.createElement("button");
  addLayer.type = "button";
  addLayer.className = "layer-add";
  localize(addLayer, "textContent", "+ Add sprite or sequence");
  addLayer.addEventListener("click", options.onAddLayer);
  const background = document.createElement("button");
  background.type = "button";
  background.className = "layer-add";
  background.addEventListener("click", options.onToggleBackground);
  root.append(list, addLayer, background);

  let dragFromIndex: number | null = null;

  const clearDropMarks = () => {
    for (const li of Array.from(list.children)) {
      (li as HTMLElement).classList.remove("drop-above", "drop-below");
    }
  };

  const buildRow = (img: PlacedImage, index: number,
    editable: boolean, checked: boolean, canPlay: boolean, playing: boolean): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row";
    li.draggable = !img.background;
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

    const visibility = document.createElement("button");
    visibility.type = "button";
    visibility.className = "layer-visibility";
    const label = img.hidden ? "Show group: {0}" : "Hide group: {0}";
    localize(visibility, "aria-label", label, name.textContent);
    localize(visibility, "title", label, name.textContent);
    visibility.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>${img.hidden ? '<path d="M4 20 20 4"/>' : ""}</svg>`;
    visibility.addEventListener("click", (event) => {
      event.stopPropagation();
      options.onToggleVisibility(img.id);
    });
    li.classList.toggle("layer-hidden", !!img.hidden);
    li.prepend(visibility);

    li.addEventListener("click", () => options.onSelect(img.id));
    if (editable && !img.background) {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = checked;
      localize(checkbox, "aria-label", "Select group: {0}", name.textContent);
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", () => options.onTogglePlaybackGroup(img.id, checkbox.checked));
      const playback = document.createElement("button");
      playback.type = "button";
      playback.className = "layer-playback";
      playback.dataset.playing = String(playing);
      playback.disabled = !canPlay && !playing;
      const label = playing ? "Pause group: {0}" : "Play group: {0}";
      localize(playback, "aria-label", label, name.textContent);
      localize(playback, "title", label, name.textContent);
      playback.addEventListener("click", (event) => {
        event.stopPropagation();
        if (playing) options.onPause(img.id);
        else options.onPlay(img.id);
      });
      li.prepend(playback, checkbox);
    }
    if (img.background) {
      li.classList.add("layer-background");
      const badge = document.createElement("span");
      badge.className = "background-badge";
      localize(badge, "textContent", "Background");
      li.append(badge);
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

  const refresh: LayersPanel["refresh"] = (images, selectedId, editable, checkedIds, playingIds) => {
    addLayer.hidden = !editable;
    background.hidden = !editable;
    const selected = images.find((img) => img.id === selectedId);
    background.disabled = !selected || selected.anim.frames.length !== 1;
    localize(background, "textContent", selected?.background ? "Unset background" : "Set as background");
    const multi = checkedIds.size > 1;
    const checkedCanPlay = multi && images.some((img) => checkedIds.has(img.id) && img.anim.frames.length > 1);
    list.innerHTML = "";
    // Top of the list corresponds to the frontmost image (last in array).
    for (let i = images.length - 1; i >= 0; i--) {
      const img = images[i];
      const checked = checkedIds.has(img.id);
      const playing = playingIds?.has(img.id) === true;
      const canPlay = multi ? checkedCanPlay : img.anim.frames.length > 1;
      const li = buildRow(img, images.length - 1 - i, editable, checked, canPlay, playing);
      if (images[i].id === selectedId) li.classList.add("selected");
      list.append(li);
    }
  };

  return { element: root, refresh };
}
