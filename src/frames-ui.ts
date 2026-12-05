import { localize } from "./language";
// Cutout Animation technique: Frames panel (Animation mode).
// Lists the frame sequence of the currently selected object: thumbnails,
// per-frame duration (ms), individual X/Y offsets, reordering by dragging
// rows and deletion. Pure view over the shared scene state via callbacks.

import type { PlacedImage } from "./images";
import type { FrameSequence } from "./frames";
import { sequenceDurationMs } from "./frames";
import type { Keyframe, RotationKey, ScaleKey, OpacityKey } from "./keyframes";

// Every keyframe track kind known to the UI (object tracks + scene camera).
export type TrackKind =
  | "position"
  | "rotation"
  | "scale"
  | "opacity"
  | "camera-position"
  | "camera-zoom";

export interface FramesPanel {
  element: HTMLElement;
  // Rebuild the list from the selected object's sequence (null hides details).
  refresh: (images: PlacedImage[], selectedId: number | null, previewFrameId?: number) => void;
  // Scene-level camera tracks data, passed for the Camera Keyframes section.
  setCameraData: (data: CameraPanelData | null) => void;
  // Highlight a keyframe row in sync with canvas/timeline selection.
  setSelectedKey: (keyId: number | null) => void;
  // Highlight a camera position key row separately (independent selection).
  setSelectedCameraKey: (keyId: number | null) => void;
}

// Snapshot of the scene camera tracks handed to the panel on every refresh —
// the panel stays a pure view and never owns scene state itself.
export interface CameraPanelData {
  positionKeys: Keyframe[];
  zoomKeys: ScaleKey[];
  positionLoop: boolean;
  zoomLoop: boolean;
}

export function createFramesPanel(options: {
  onPreviewFrame: (frameId: number) => void;
  onAddFrame: () => void;
  onSetDuration: (frameIndex: number, ms: number) => void;
  onSetOffset: (frameIndex: number, axis: "x" | "y", value: number) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (frameIndex: number) => void;
  onToggleLoop: () => void;
  // Position keyframes of the selected object.
  onAddKeyframe: () => void;
  onSelectKeyframe: (keyId: number | null) => void;
  onSetKeyCoordinate: (keyId: number, axis: "x" | "y", value: number) => void;
  onRemoveKeyframe: (keyId: number) => void;
  // Rotation keyframes: an independent track over the same time mechanism.
  onAddRotationKeyframe: () => void;
  onSetRotationKeyValue: (keyId: number, degrees: number) => void;
  onRemoveRotationKeyframe: (keyId: number) => void;
  // Scale keyframes: another independent track (% of base size).
  onAddScaleKeyframe: () => void;
  onSetScaleKeyValue: (keyId: number, percent: number) => void;
  onRemoveScaleKeyframe: (keyId: number) => void;
  // Opacity keyframes: an independent track (% of full visibility).
  onAddOpacityKeyframe: () => void;
  onSetOpacityKeyValue: (keyId: number, percent: number) => void;
  onRemoveOpacityKeyframe: (keyId: number) => void;
  // Camera keyframes (scene-level, shown when no object is selected): two
  // independent tracks over the same mechanism. Position keys carry the
  // animated frame center (scene units), zoom keys percents of the base size.
  onAddCameraPositionKeyframe: () => void;
  onSelectCameraPositionKeyframe: (keyId: number | null) => void;
  onSetCameraKeyCoordinate: (keyId: number, axis: "x" | "y", value: number) => void;
  onRemoveCameraPositionKeyframe: (keyId: number) => void;
  onAddCameraZoomKeyframe: () => void;
  onSetCameraZoomKeyValue: (keyId: number, percent: number) => void;
  onRemoveCameraZoomKeyframe: (keyId: number) => void;
  // Cyclic playback toggle for each keyframe track (independent durations).
  onToggleTrackLoop: (track: TrackKind) => void;
}): FramesPanel {
  const root = document.createElement("aside");
  root.className = "layers-panel frames-panel";

  const heading = document.createElement("h3");
  heading.className = "layers-heading";
  localize(heading, "textContent", "Frames");

  const hint = document.createElement("p");
  hint.className = "frames-hint";
  localize(hint, "textContent", "Select an object in Layers to edit its frames.");

  const loopRow = document.createElement("label");
  loopRow.className = "frames-loop";
  const loopCheckbox = document.createElement("input");
  loopCheckbox.type = "checkbox";
  const loopLabel = document.createElement("span");
  localize(loopLabel, "textContent", "Loop sequence");
  loopCheckbox.addEventListener("change", () => options.onToggleLoop());
  loopRow.append(loopCheckbox, loopLabel);

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "frames-add-button";
  localize(addButton, "textContent", "Add Frame");
  addButton.addEventListener("click", () => options.onAddFrame());

  const list = document.createElement("ul");
  list.className = "layers-list frames-list";

  const info = document.createElement("p");
  info.className = "frames-info";

  // --- Position keyframes of the selected object -------------------------
  const keysHeading = document.createElement("h3");
  keysHeading.className = "layers-heading";
  localize(keysHeading, "textContent", "Position Keyframes");

  const addKeyButton = document.createElement("button");
  addKeyButton.type = "button";
  addKeyButton.className = "frames-add-button keyframe-add";
  localize(addKeyButton, "textContent", "Add Keyframe");
  addKeyButton.addEventListener("click", () => options.onAddKeyframe());

  const keysHint = document.createElement("p");
  keysHint.className = "frames-hint keys-hint";
  localize(keysHint, "textContent", "No keyframes yet. Add one at the current time.");

  const keysList = document.createElement("ul");
  keysList.className = "layers-list keys-list";

  // Cyclic playback toggle for this track (independent cycle length).
  const makeTrackLoopRow = (
    track: TrackKind,
    label: string
  ): { row: HTMLLabelElement; checkbox: HTMLInputElement } => {
    const row = document.createElement("label");
    row.className = "frames-loop track-loop";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    const span = document.createElement("span");
    localize(span, "textContent", label);
    checkbox.addEventListener("change", () => options.onToggleTrackLoop(track));
    row.append(checkbox, span);
    return { row, checkbox };
  };
  const positionLoop = makeTrackLoopRow("position", "Loop track");

  // --- Camera keyframes (scene-level, shown when no object is selected) ----
  // Two independent tracks over the same mechanism: the animated frame center
  // (position keys) and the zoom percent. They move the composition only;
  // editor workspace navigation is a separate view transform.
  const camHeading = document.createElement("h3");
  camHeading.className = "layers-heading";
  localize(camHeading, "textContent", "Camera Keyframes");

  const camHint = document.createElement("p");
  camHint.className = "frames-hint keys-hint";
  localize(camHint, "textContent", "Camera animation applies to the scene, not an object.");

  const addCamPosKeyButton = document.createElement("button");
  addCamPosKeyButton.type = "button";
  addCamPosKeyButton.className = "frames-add-button keyframe-add";
  localize(addCamPosKeyButton, "textContent", "Add Camera Position Key");
  addCamPosKeyButton.addEventListener("click", () => options.onAddCameraPositionKeyframe());

  const camPosKeysList = document.createElement("ul");
  camPosKeysList.className = "layers-list keys-list";
  const cameraPositionLoop = makeTrackLoopRow("camera-position", "Loop track");

  const addCamZoomKeyButton = document.createElement("button");
  addCamZoomKeyButton.type = "button";
  addCamZoomKeyButton.className = "frames-add-button keyframe-add";
  localize(addCamZoomKeyButton, "textContent", "Add Camera Zoom Key");
  addCamZoomKeyButton.addEventListener("click", () => options.onAddCameraZoomKeyframe());

  const camZoomKeysList = document.createElement("ul");
  camZoomKeysList.className = "layers-list keys-list";
  const cameraZoomLoop = makeTrackLoopRow("camera-zoom", "Loop track");

  // --- Rotation keyframes of the selected object --------------------------
  const rotHeading = document.createElement("h3");
  rotHeading.className = "layers-heading";
  localize(rotHeading, "textContent", "Rotation Keyframes");

  const addRotKeyButton = document.createElement("button");
  addRotKeyButton.type = "button";
  addRotKeyButton.className = "frames-add-button keyframe-add";
  localize(addRotKeyButton, "textContent", "Add Rotation Key");
  addRotKeyButton.addEventListener("click", () => options.onAddRotationKeyframe());

  const rotHint = document.createElement("p");
  rotHint.className = "frames-hint keys-hint";
  localize(rotHint, "textContent", "No rotation keyframes yet. Add one at the current time.");

  const rotKeysList = document.createElement("ul");
  rotKeysList.className = "layers-list keys-list";
  const rotationLoop = makeTrackLoopRow("rotation", "Loop track");

  // --- Scale keyframes of the selected object -----------------------------
  const scaleHeading = document.createElement("h3");
  scaleHeading.className = "layers-heading";
  localize(scaleHeading, "textContent", "Scale Keyframes");

  const addScaleKeyButton = document.createElement("button");
  addScaleKeyButton.type = "button";
  addScaleKeyButton.className = "frames-add-button keyframe-add";
  localize(addScaleKeyButton, "textContent", "Add Scale Key");
  addScaleKeyButton.addEventListener("click", () => options.onAddScaleKeyframe());

  const scaleHint = document.createElement("p");
  scaleHint.className = "frames-hint keys-hint";
  localize(scaleHint, "textContent", "No scale keyframes yet. Add one at the current time.");

  const scaleKeysList = document.createElement("ul");
  scaleKeysList.className = "layers-list keys-list";
  const scaleLoop = makeTrackLoopRow("scale", "Loop track");

  // --- Opacity keyframes of the selected object -----------------------------
  const opacityHeading = document.createElement("h3");
  opacityHeading.className = "layers-heading";
  localize(opacityHeading, "textContent", "Opacity Keyframes");

  const addOpacityKeyButton = document.createElement("button");
  addOpacityKeyButton.type = "button";
  addOpacityKeyButton.className = "frames-add-button keyframe-add";
  localize(addOpacityKeyButton, "textContent", "Add Opacity Key");
  addOpacityKeyButton.addEventListener("click", () => options.onAddOpacityKeyframe());

  const opacityHint = document.createElement("p");
  opacityHint.className = "frames-hint keys-hint";
  localize(opacityHint, "textContent", "No opacity keyframes yet. Add one at the current time.");

  const opacityKeysList = document.createElement("ul");
  opacityKeysList.className = "layers-list keys-list";
  const opacityLoop = makeTrackLoopRow("opacity", "Loop track");

  const tracks = document.createElement("div");
  tracks.className = "frame-tracks";
  tracks.append(
    keysHeading, addKeyButton, positionLoop.row, keysHint, keysList,
    camHeading, camHint, addCamPosKeyButton, cameraPositionLoop.row, camPosKeysList,
    addCamZoomKeyButton, cameraZoomLoop.row, camZoomKeysList,
    rotHeading, addRotKeyButton, rotationLoop.row, rotHint, rotKeysList,
    scaleHeading, addScaleKeyButton, scaleLoop.row, scaleHint, scaleKeysList,
    opacityHeading, addOpacityKeyButton, opacityLoop.row, opacityHint, opacityKeysList
  );
  root.append(heading, hint, loopRow, addButton, list, info, tracks);

  let selectedKeyId: number | null = null;
  let selectedCameraKeyId: number | null = null;

  // Camera position key row: same layout as object position keys (X/Y of the
  // frame center in scene units), routed to the camera callbacks.
  const buildCameraPositionKeyRow = (key: Keyframe): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";
    li.dataset.keyId = String(key.id);
    if (key.id === selectedCameraKeyId) li.classList.add("selected");

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const makeCoordInput = (axis: "x" | "y"): HTMLInputElement => {
      const input = document.createElement("input");
      input.type = "number";
      input.className = "frame-offset";
      input.step = "10";
      input.value = String(Math.round(axis === "x" ? key.x : key.y));
      localize(input, "title", "Camera center {0} (scene units)", axis.toUpperCase());
      input.addEventListener("change", () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) {
          input.value = String(Math.round(axis === "x" ? key.x : key.y));
          return;
        }
        options.onSetCameraKeyCoordinate(key.id, axis, v);
      });
      return input;
    };

    const coords = document.createElement("span");
    coords.className = "frame-fields";
    const xLabel = document.createElement("label");
    xLabel.className = "frame-field";
    const xPrefix = document.createElement("span");
    xPrefix.textContent = "X";
    xLabel.append(xPrefix, makeCoordInput("x"));
    const yLabel = document.createElement("label");
    yLabel.className = "frame-field";
    const yPrefix = document.createElement("span");
    yPrefix.textContent = "Y";
    yLabel.append(yPrefix, makeCoordInput("y"));
    coords.append(xLabel, yLabel);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove camera keyframe");
    removeButton.addEventListener("click", () => options.onRemoveCameraPositionKeyframe(key.id));

    li.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).tagName !== "INPUT") {
        options.onSelectCameraPositionKeyframe(key.id);
      }
    });

    li.append(num, coords, removeButton);
    return li;
  };

  // Camera zoom key row: same layout as object scale keys (% of base size).
  const buildCameraZoomKeyRow = (key: ScaleKey): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const pctWrap = document.createElement("label");
    pctWrap.className = "frame-field";
    const pctPrefix = document.createElement("span");
    pctPrefix.textContent = "%";
    const pctInput = document.createElement("input");
    pctInput.type = "number";
    pctInput.className = "frame-offset";
    pctInput.step = "5";
    pctInput.min = "1";
    pctInput.value = String(Math.round(key.value * 100) / 100);
    localize(pctInput, "title", "Camera zoom at this keyframe (% of base fit)");
    pctInput.addEventListener("change", () => {
      const v = parseFloat(pctInput.value);
      if (!Number.isFinite(v) || v <= 0) {
        pctInput.value = String(Math.round(key.value * 100) / 100);
        return;
      }
      options.onSetCameraZoomKeyValue(key.id, v);
    });
    pctWrap.append(pctPrefix, pctInput);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove camera zoom keyframe");
    removeButton.addEventListener("click", () => options.onRemoveCameraZoomKeyframe(key.id));

    li.append(num, pctWrap, removeButton);
    return li;
  };

  const buildKeyRow = (key: Keyframe): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";
    li.dataset.keyId = String(key.id);
    if (key.id === selectedKeyId) li.classList.add("selected");

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const makeCoordInput = (axis: "x" | "y"): HTMLInputElement => {
      const input = document.createElement("input");
      input.type = "number";
      input.className = "frame-offset";
      input.step = "10";
      input.value = String(Math.round(axis === "x" ? key.x : key.y));
      localize(input, "title", "Keyframe {0} (scene units)", axis.toUpperCase());
      input.addEventListener("change", () => {
        const v = parseFloat(input.value);
        if (!Number.isFinite(v)) {
          input.value = String(Math.round(axis === "x" ? key.x : key.y));
          return;
        }
        options.onSetKeyCoordinate(key.id, axis, v);
      });
      return input;
    };

    const coords = document.createElement("span");
    coords.className = "frame-fields";
    const xLabel = document.createElement("label");
    xLabel.className = "frame-field";
    const xPrefix = document.createElement("span");
    xPrefix.textContent = "X";
    xLabel.append(xPrefix, makeCoordInput("x"));
    const yLabel = document.createElement("label");
    yLabel.className = "frame-field";
    const yPrefix = document.createElement("span");
    yPrefix.textContent = "Y";
    yLabel.append(yPrefix, makeCoordInput("y"));
    coords.append(xLabel, yLabel);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove keyframe");
    removeButton.addEventListener("click", () => options.onRemoveKeyframe(key.id));

    li.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).tagName !== "INPUT") {
        options.onSelectKeyframe(key.id); // workspace owns the selection state
      }
    });

    li.append(num, coords, removeButton);
    return li;
  };

  const buildRotationKeyRow = (key: RotationKey): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const angleWrap = document.createElement("label");
    angleWrap.className = "frame-field";
    const anglePrefix = document.createElement("span");
    anglePrefix.textContent = "\u00b0";
    const angleInput = document.createElement("input");
    angleInput.type = "number";
    angleInput.className = "frame-offset";
    angleInput.step = "1";
    angleInput.value = String(Math.round(key.value * 100) / 100);
    localize(angleInput, "title", "Rotation angle at this keyframe (degrees)");
    angleInput.addEventListener("change", () => {
      const v = parseFloat(angleInput.value);
      if (!Number.isFinite(v)) {
        angleInput.value = String(Math.round(key.value * 100) / 100);
        return;
      }
      options.onSetRotationKeyValue(key.id, v);
    });
    angleWrap.append(anglePrefix, angleInput);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove rotation keyframe");
    removeButton.addEventListener("click", () => options.onRemoveRotationKeyframe(key.id));

    li.append(num, angleWrap, removeButton);
    return li;
  };

  const buildScaleKeyRow = (key: ScaleKey): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const pctWrap = document.createElement("label");
    pctWrap.className = "frame-field";
    const pctPrefix = document.createElement("span");
    pctPrefix.textContent = "%";
    const pctInput = document.createElement("input");
    pctInput.type = "number";
    pctInput.className = "frame-offset";
    pctInput.step = "5";
    pctInput.min = "1";
    pctInput.value = String(Math.round(key.value * 100) / 100);
    localize(pctInput, "title", "Scale at this keyframe (% of base size)");
    pctInput.addEventListener("change", () => {
      const v = parseFloat(pctInput.value);
      if (!Number.isFinite(v) || v <= 0) {
        pctInput.value = String(Math.round(key.value * 100) / 100);
        return;
      }
      options.onSetScaleKeyValue(key.id, v);
    });
    pctWrap.append(pctPrefix, pctInput);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove scale keyframe");
    removeButton.addEventListener("click", () => options.onRemoveScaleKeyframe(key.id));

    li.append(num, pctWrap, removeButton);
    return li;
  };

  const buildOpacityKeyRow = (key: OpacityKey): HTMLLIElement => {
    const li = document.createElement("li");
    li.className = "layer-row key-row";

    const num = document.createElement("span");
    num.className = "frame-num";
    localize(num, "textContent", "{0}s", parseFloat(key.time.toFixed(2)));

    const pctWrap = document.createElement("label");
    pctWrap.className = "frame-field";
    const pctPrefix = document.createElement("span");
    pctPrefix.textContent = "%";
    const pctInput = document.createElement("input");
    pctInput.type = "number";
    pctInput.className = "frame-offset";
    pctInput.step = "5";
    pctInput.min = "0";
    pctInput.max = "100";
    pctInput.value = String(Math.round(key.value * 100) / 100);
    localize(pctInput, "title", "Opacity at this keyframe (0..100 percent)");
    pctInput.addEventListener("change", () => {
      const v = parseFloat(pctInput.value);
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        pctInput.value = String(Math.round(key.value * 100) / 100);
        return;
      }
      options.onSetOpacityKeyValue(key.id, v);
    });
    pctWrap.append(pctPrefix, pctInput);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "frame-remove";
    removeButton.textContent = "\u00d7";
    localize(removeButton, "title", "Remove opacity keyframe");
    removeButton.addEventListener("click", () => options.onRemoveOpacityKeyframe(key.id));

    li.append(num, pctWrap, removeButton);
    return li;
  };

  let dragFromIndex: number | null = null;

  const clearDropMarks = () => {
    for (const li of Array.from(list.children)) {
      (li as HTMLElement).classList.remove("drop-above", "drop-below");
    }
  };

  const buildRow = (seq: FrameSequence, index: number, previewFrameId?: number): HTMLLIElement => {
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
    localize(durInput, "title", "Duration (ms)");
    durInput.addEventListener("change", () => {
      const v = parseInt(durInput.value, 10);
      if (!Number.isFinite(v) || v <= 0) {
        durInput.value = String(frame.durationMs);
        return;
      }
      options.onSetDuration(index, v);
    });
    const durUnit = document.createElement("span");
    localize(durUnit, "textContent", "ms");
    durWrap.append(durInput, durUnit);

    const makeAxisInput = (axis: "x" | "y"): HTMLInputElement => {
      const input = document.createElement("input");
      input.type = "number";
      input.className = "frame-offset";
      input.step = "10";
      input.value = String(axis === "x" ? frame.offsetX : frame.offsetY);
      localize(input, "title", "Offset {0} (scene units)", axis.toUpperCase());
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
    localize(removeButton, "title", "Remove frame");
    removeButton.disabled = seq.frames.length <= 1;
    removeButton.addEventListener("click", () => options.onRemove(index));

    if (previewFrameId !== undefined) {
      const showFrame = document.createElement("button");
      showFrame.type = "button";
      showFrame.className = "frame-thumbnail-button";
      localize(showFrame, "aria-label", "Show frame: {0}", frame.source.name);
      showFrame.title = frame.source.name;
      showFrame.setAttribute("aria-pressed", String(previewFrameId === frame.id));
      showFrame.append(thumb);
      showFrame.addEventListener("click", () => options.onPreviewFrame(frame.id));
      li.append(showFrame);
    } else {
      li.append(thumb);
    }
    li.append(num, durWrap, offWrap, removeButton);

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

  const refresh: FramesPanel["refresh"] = (images, selectedId, previewFrameId) => {
    const img = images.find((i) => i.id === selectedId) ?? null;
    const editable = img !== null;
    hint.style.display = editable ? "none" : "";
    loopRow.style.display = editable ? "" : "none";
    addButton.style.display = editable ? "" : "none";
    list.style.display = editable ? "" : "none";
    info.style.display = editable ? "" : "none";
    keysHeading.style.display = editable ? "" : "none";
    addKeyButton.style.display = editable ? "" : "none";
    rotHeading.style.display = editable ? "" : "none";
    addRotKeyButton.style.display = editable ? "" : "none";
    scaleHeading.style.display = editable ? "" : "none";
    addScaleKeyButton.style.display = editable ? "" : "none";
    opacityHeading.style.display = editable ? "" : "none";
    addOpacityKeyButton.style.display = editable ? "" : "none";
    for (const l of [positionLoop, rotationLoop, scaleLoop, opacityLoop]) {
      l.row.style.display = editable ? "" : "none";
    }
    if (!img) {
      list.innerHTML = "";
      keysList.innerHTML = "";
      rotKeysList.innerHTML = "";
      scaleKeysList.innerHTML = "";
      opacityKeysList.innerHTML = "";
      keysHint.style.display = "none";
      rotHint.style.display = "none";
      scaleHint.style.display = "none";
      opacityHint.style.display = "none";
      selectedKeyId = null;
      refreshCameraSection(); // camera tracks are scene-level: always available
      return;
    }
    loopCheckbox.checked = img.anim.loop;
    // Track loop toggles reflect each track's independent cyclic playback flag.
    positionLoop.checkbox.checked = img.track.loop;
    rotationLoop.checkbox.checked = img.rotTrack.loop;
    scaleLoop.checkbox.checked = img.scaleTrack.loop;
    opacityLoop.checkbox.checked = img.opacityTrack.loop;
    list.innerHTML = "";
    // Top of the list = first frame of the sequence.
    for (let i = 0; i < img.anim.frames.length; i++) {
      list.append(buildRow(img.anim, i, previewFrameId));
    }
    localize(info, "textContent", "{0} frame(s) · {1} ms cycle", img.anim.frames.length, sequenceDurationMs(
      img.anim
    ));

    // Keyframe rows (sorted by time, as stored in the track).
    if (selectedKeyId !== null && !img.track.keyframes.some((k) => k.id === selectedKeyId)) {
      selectedKeyId = null;
    }
    keysList.innerHTML = "";
    for (const key of img.track.keyframes) {
      keysList.append(buildKeyRow(key));
    }
    keysHint.style.display = img.track.keyframes.length === 0 ? "" : "none";

    // Rotation keyframe rows (independent track, sorted by time).
    rotKeysList.innerHTML = "";
    for (const key of img.rotTrack.keys) {
      rotKeysList.append(buildRotationKeyRow(key));
    }
    rotHint.style.display = img.rotTrack.keys.length === 0 ? "" : "none";

    // Scale keyframe rows (independent track, sorted by time).
    scaleKeysList.innerHTML = "";
    for (const key of img.scaleTrack.keys) {
      scaleKeysList.append(buildScaleKeyRow(key));
    }
    scaleHint.style.display = img.scaleTrack.keys.length === 0 ? "" : "none";

    // Opacity keyframe rows (independent track, sorted by time).
    opacityKeysList.innerHTML = "";
    for (const key of img.opacityTrack.keys) {
      opacityKeysList.append(buildOpacityKeyRow(key));
    }
    opacityHint.style.display = img.opacityTrack.keys.length === 0 ? "" : "none";

    refreshCameraSection();
  };

  // --- Camera Keyframes section ---------------------------------------------
  // Scene-level data handed in by the workspace; null hides the whole section.
  let cameraData: CameraPanelData | null = null;

  const refreshCameraSection = () => {
    const visible = cameraData !== null;
    camHeading.style.display = visible ? "" : "none";
    camHint.style.display = visible ? "" : "none";
    addCamPosKeyButton.style.display = visible ? "" : "none";
    cameraPositionLoop.row.style.display = visible ? "" : "none";
    camPosKeysList.style.display = visible ? "" : "none";
    addCamZoomKeyButton.style.display = visible ? "" : "none";
    cameraZoomLoop.row.style.display = visible ? "" : "none";
    camZoomKeysList.style.display = visible ? "" : "none";
    if (!cameraData) return;
    cameraPositionLoop.checkbox.checked = cameraData.positionLoop;
    cameraZoomLoop.checkbox.checked = cameraData.zoomLoop;
    if (selectedCameraKeyId !== null && !cameraData.positionKeys.some((k) => k.id === selectedCameraKeyId)) {
      selectedCameraKeyId = null;
    }
    camPosKeysList.innerHTML = "";
    for (const key of cameraData.positionKeys) {
      camPosKeysList.append(buildCameraPositionKeyRow(key));
    }
    camZoomKeysList.innerHTML = "";
    for (const key of cameraData.zoomKeys) {
      camZoomKeysList.append(buildCameraZoomKeyRow(key));
    }
  };

  const setCameraData = (data: CameraPanelData | null) => {
    cameraData = data;
    refreshCameraSection();
  };

  const setSelectedKey = (keyId: number | null) => {
    selectedKeyId = keyId;
    for (const li of Array.from(keysList.children)) {
      const el = li as HTMLElement;
      el.classList.toggle("selected", Number(el.dataset.keyId) === keyId);
    }
  };

  const setSelectedCameraKey = (keyId: number | null) => {
    selectedCameraKeyId = keyId;
    for (const li of Array.from(camPosKeysList.children)) {
      const el = li as HTMLElement;
      el.classList.toggle("selected", Number(el.dataset.keyId) === keyId);
    }
  };

  return { element: root, refresh, setCameraData, setSelectedKey, setSelectedCameraKey };
}
