import { localize, translate, createLanguageSwitcher } from "./language";
import { Scene, type FrameRect } from "./scene";
import { Camera } from "./camera";
import { renderFramedScene, renderScene, hitTestHandle } from "./renderer";
import { CORNER_LIST, displayCameraZoom, displayCornerPos, displayFrameCenter, displayFrameRect, hitTestImage, displayScale, translateDisplayed } from "./render";
import {
  PlacedImage,
  Corner,
  importImages,
  placeNewImages,
  duplicateImage,
  resizeImagePreservingAspect,
} from "./images";
import { createLayersPanel } from "./layers";
import { createFramesPanel } from "./frames-ui";
import { createFrameStrip } from "./frame-strip";
import { copyImageState, copySceneState, createHistory } from "./history";
import { downloadVideo, recordScene } from "./scene-recording";
import { createCameraStrip } from "./camera-strip";
import { Timeline } from "./timeline";
import { createTimelineUI } from "./timeline-ui";
import { openFramePreview } from "./preview";
import type { PreviewHandle } from "./preview";
import { frameAtTime, makeFrame, moveFrame, removeFrame, sequenceDurationMs, type AnimFrame } from "./frames";
import { downloadProject, loadProjectFromFile } from "./project";
import type { Keyframe, RotationKey, ScaleKey, OpacityKey } from "./keyframes";
import {
  addKeyframe,
  moveKeyframeToTime,
  removeKeyframe,
  addRotationKeyframe,
  moveRotationKeyToTime,
  removeRotationKeyframe,
  addScaleKeyframe,
  moveScaleKeyToTime,
  removeScaleKeyframe,
  addOpacityKeyframe,
  moveOpacityKeyToTime,
  removeOpacityKeyframe,
  addCameraPositionKeyframe,
  removeCameraPositionKeyframe,
  addCameraZoomKeyframe,
  removeCameraZoomKeyframe,
} from "./keyframes";

const FRAME_EDGE_HIT = 12; // screen px: grabbing the frame border moves the frame

// Workspace interaction modes. All share the same Scene/Camera/images state.
type Mode = "scene" | "camera" | "animation";

export function renderWorkspace(
  technique: string,
  onBackToMenu: () => void,
  initial?: { scene: Scene; images: PlacedImage[] },
): HTMLElement {
  const root = document.createElement("div");
  root.className = "screen workspace";

  const header = document.createElement("header");
  header.className = "workspace-header";

  const backButton = document.createElement("button");
  backButton.className = "back-button";
  backButton.type = "button";
  localize(backButton, "textContent", "← Main Menu");
  backButton.addEventListener("click", onBackToMenu);

  localize(root, "aria-label", technique);

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/webp";
  fileInput.multiple = true;
  fileInput.className = "hidden-file-input";

  // Shared loader: decodes accepted files and returns ready placed images.
  const loadFiles = async (files: File[]): Promise<PlacedImage[] | null> => {
    if (files.length === 0) return null;
    try {
      return await importImages(files);
    } catch (err) {
      console.error(err);
      return null;
    }
  };

  let importRequest: { target: PlacedImage | null } | null = null;
  fileInput.addEventListener("cancel", () => { importRequest = null; });

  fileInput.addEventListener("change", async () => {
    const files = Array.from(fileInput.files ?? []);
    const request = importRequest;
    importRequest = null;
    fileInput.value = "";
    if (!request || files.length === 0) return;

    const images = await loadFiles(files);
    if (!images?.length) return;

    if (request.target && (!placed.includes(request.target) || request.target.background)) return;
    const target = request.target ?? images[0];
    const addedFrames = (request.target ? images : images.slice(1))
      .map((image) => makeFrame(image.source));
    target.anim.frames.push(...addedFrames);
    if (!request.target) {
      const startCount = placed.length;
      placed.push(target);
      placeNewImages(placed, scene, startCount);
      selectedId = target.id;
    }
    if (mode === "scene" && selectedId === target.id) {
      groupPlayback.delete(target.id);
      previewFrameId = request.target ? addedFrames[0].id : target.anim.frames[0].id;
    }
    syncUi();
    requestDraw();
  });

  const duplicateButton = document.createElement("button");
  duplicateButton.className = "duplicate-button";
  duplicateButton.type = "button";
  localize(duplicateButton, "textContent", "Duplicate");
  duplicateButton.disabled = true;

  // Save Project: downloads the whole document as one self-contained JSON file
  // (see ./project). Available in every mode — it serializes only persistent
  // data, never transient UI or playback-computed values.
  const saveProjectButton = document.createElement("button");
  saveProjectButton.className = "save-project-button";
  saveProjectButton.type = "button";
  localize(saveProjectButton, "textContent", "Save Project");

  // Load Project: picks a saved .json file and restores the whole document.
  // Parsing/validation happens in ./project; the current composition is only
  // replaced after every piece decoded successfully (see applyLoaded below).
  const loadProjectButton = document.createElement("button");
  loadProjectButton.className = "save-project-button";
  loadProjectButton.type = "button";
  localize(loadProjectButton, "textContent", "Load Project");

  // Preview: opens a clean, frame-clipped view of the composition with
  // playback (see ./preview). It reuses the same Scene / Camera / Timeline /
  // images state and the same rendering & playback mechanisms — it never
  // modifies the composition, in either direction.
  const previewButton = document.createElement("button");
  previewButton.className = "preview-button";
  previewButton.type = "button";
  localize(previewButton, "textContent", "Preview");

  const projectFileInput = document.createElement("input");
  projectFileInput.type = "file";
  projectFileInput.accept = "application/json,.json";
  projectFileInput.className = "hidden-file-input";

  const shortcuts = document.createElement("details");
  shortcuts.className = "shortcut-help";
  const helpButton = document.createElement("summary");
  helpButton.textContent = "?";
  localize(helpButton, "aria-label", "Keyboard shortcuts");
  localize(helpButton, "title", "Keyboard shortcuts");
  const helpList = document.createElement("dl");
  for (const [keys, label] of [
    ["⌘Z / Ctrl+Z", "Undo"],
    ["⌘⇧Z / Ctrl+Shift+Z / Ctrl+Y", "Redo"],
    ["⌘D / Ctrl+D", "Duplicate"],
    ["⌘S / Ctrl+S", "Save Project"],
    ["⌘O / Ctrl+O", "Load Project"],
    ["Space", "Play or pause"],
    ["1 / 2 / 3", "Scene / Camera / Animation"],
    ["P", "Preview"],
    ["↕", "Scene zoom at pointer"],
    ["0", "Reset scene zoom"],
    ["Shift / Ctrl / ⌘", "Shift: select a range · Ctrl/⌘: select frames"],
    ["⌫ / Delete", "Delete selected groups"],
    ["⌫ / Delete", "Delete selected frames while using a frame track"],
    ["Esc", "Close tools or preview"],
    ["?", "Keyboard shortcuts"],
  ]) {
    const key = document.createElement("dt");
    key.textContent = keys;
    const description = document.createElement("dd");
    localize(description, "textContent", label);
    helpList.append(key, description);
  }
  shortcuts.append(helpButton, helpList);
  const recordButton = document.createElement("button");
  recordButton.type = "button";
  recordButton.className = "record-button";
  localize(recordButton, "textContent", "Record");
  const scenePlayButton = document.createElement("button");
  scenePlayButton.type = "button";
  scenePlayButton.className = "scene-play-button";
  header.append(
    backButton,
    shortcuts,
    recordButton,
    scenePlayButton,
    createLanguageSwitcher(),
    projectFileInput,
    fileInput
  );

  const body = document.createElement("div");
  body.className = "workspace-body";

  // Left column: canvas on top, timeline strip below (Animation mode only).
  const canvasColumn = document.createElement("div");
  canvasColumn.className = "canvas-column";

  const viewport = document.createElement("main");
  viewport.className = "canvas";

  const canvas = document.createElement("canvas");
  canvas.className = "stage-canvas";

  // Overlay for keyframe coordinate editing: a small diamond handle placed at
  // the selected keyframe's stored coordinates (Animation mode only).
  const keyOverlay = document.createElement("div");
  keyOverlay.className = "key-overlay";
  const keyHandle = document.createElement("div");
  keyHandle.className = "key-handle";
  keyOverlay.append(keyHandle);

  const frameSwitcher = document.createElement("div");
  frameSwitcher.className = "frame-switcher";
  frameSwitcher.hidden = true;
  const frameCounter = document.createElement("span");
  frameCounter.setAttribute("aria-live", "polite");
  const frameStep = (label: string, symbol: string, step: number) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = symbol;
    localize(button, "aria-label", label);
    button.addEventListener("click", () => {
      const img = selectedImage();
      if (!img) return;
      const frames = img.anim.frames;
      const index = frames.findIndex((frame) => frame.id === displayedFrame(img)?.id);
      selectPreviewFrame(frames[(index + step + frames.length) % frames.length].id);
    });
    return button;
  };
  frameSwitcher.append(
    frameStep("Previous frame", "‹", -1), frameCounter, frameStep("Next frame", "›", 1)
  );
  viewport.append(canvas, keyOverlay, frameSwitcher);

  canvasColumn.append(viewport);
  body.append(canvasColumn);

  // Right column: Layers always; Frames panel additionally in Animation mode.
  const sidePanels = document.createElement("div");
  sidePanels.className = "side-panels";
  root.append(header, body);

  // Scene is mutable only in its frame parameters; width/height are readonly.
  // Project loading rebuilds it entirely, so the workspace holds it via `let`.
  let scene = initial?.scene ?? new Scene(3840, 3840, 3840, 3840);
  const camera = new Camera();
  let sceneZoom = 1;
  let sceneOffset = { x: 0, y: 0 };
  const timeline = new Timeline(); // shared playback clock (camera/objects/effects)
  const captureClock = new Timeline();
  const masterClock = new Timeline();
  let masterActive = false;
  const cameraTime = () => masterActive ? masterClock.currentTime : captureClock.currentTime;
  const sceneTime = () => masterActive ? masterClock.currentTime : timeline.currentTime;
  const sceneAnimating = () => masterActive || mode === "animation";
  const previewCamera = new Camera();
  let cameraDraft: { x: number; y: number; zoom: number } | null = null;
  let resizingCamera = false;
  const groupPlayback = new Map<number, Timeline>();
  const checkedGroups = new Set<number>();
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const placed = initial?.images ?? [];
  const history = createHistory<{
    scene: Scene;
    images: PlacedImage[];
    duration: number;
    loop: boolean;
    selectedId: number | null;
  }>();
  let restoringHistory = false;
  let selectedId: number | null = null;
  let editingObjectId: number | null = null;
  let previewFrameId: number | null = null;
  let mode: Mode = "scene"; // Scene is active by default
  // Active clean frame preview overlay (see the Preview button handling below).
  let preview: PreviewHandle | null = null;
  let recording: ReturnType<typeof recordScene> | null = null;
  const finishRecording = () => {
    recording = null;
    recordButton.disabled = false;
    recordButton.setAttribute("aria-pressed", "false");
    localize(recordButton, "textContent", "Record");
  };
  recordButton.addEventListener("click", () => {
    if (recording) {
      recordButton.disabled = true;
      recording.stop();
      return;
    }
    const onError = () => {
      finishRecording();
      window.alert(translate("Could not record video"));
    };
    try {
      recording = recordScene(scene, (video) => {
        finishRecording();
        downloadVideo(video);
      }, onError);
      recordButton.setAttribute("aria-pressed", "true");
      localize(recordButton, "textContent", "Stop and save recording");
      requestDraw();
    } catch {
      onError();
    }
  });

  const cameraPose = () => cameraDraft ?? {
    ...displayFrameCenter(scene, cameraTime(), true),
    zoom: displayCameraZoom(scene, cameraTime(), true),
  };

  const captureFrame = (): FrameRect => {
    if (!cameraDraft || masterActive) return displayFrameRect(scene, cameraTime(), true);
    const w = scene.frameWidth * cameraDraft.zoom;
    const h = scene.frameHeight * cameraDraft.zoom;
    return { x: cameraDraft.x - w / 2, y: cameraDraft.y - h / 2, w, h };
  };

  scenePlayButton.addEventListener("click", () => {
    if (preview) return;
    if (masterClock.playing) {
      masterClock.pause();
    } else {
      const start = cameraTime();
      masterClock.setDuration(cameraDuration(cameraTimes()));
      masterClock.seek(start);
      masterActive = true;
      cameraDraft = null;
      captureClock.pause();
      timeline.pause();
      stopGroupPlayback();
      masterClock.play();
    }
    requestDraw();
  });

  const leaveMasterPlayback = () => {
    if (!masterActive) return;
    const time = masterClock.currentTime;
    masterClock.stop();
    masterActive = false;
    captureClock.setDuration(cameraDuration(cameraTimes()));
    captureClock.seek(time);
  };

  const recordEdit = () => {
    if (restoringHistory || dragMode !== "none" || draggedTimelineKey) return;
    const { duration, loop } = timeline;
    const key = JSON.stringify([scene, placed, duration, loop],
      (field, value) => field === "source" ? undefined : value);
    history.record(key, () => ({
      scene: copySceneState(scene), images: placed.map(copyImageState), duration, loop, selectedId,
    }));
  };

  const setMode = (next: Mode) => {
    if (preview) return; // the preview is read-only: no mode switch while open
    if (mode === next) return;
    leaveMasterPlayback();
    editingObjectId = null;
    stopGroupPlayback();
    mode = next;
    // Objects, their parameters, layer order and frame position are untouched:
    // all modes operate on the same shared scene state.
    syncUi();
    requestDraw();
  };

  const selectedImage = (): PlacedImage | null =>
    placed.find((i) => i.id === selectedId) ?? null;

  const isEditingObject = () =>
    mode === "scene" && selectedId !== null && editingObjectId === selectedId;

  const scenePreviewFrame = () => {
    if (mode !== "scene") return undefined;
    const frames = selectedImage()?.anim.frames;
    return frames?.find((frame) => frame.id === previewFrameId) ?? frames?.[0];
  };

  const stopGroupPlayback = () => {
    groupPlayback.clear();
  };

  const activePlaybackIds = () => new Set([...groupPlayback]
    .filter(([, clock]) => clock.playing).map(([id]) => id));

  const playGroups = (id: number) => {
    if (mode !== "scene" || preview) return;
    leaveMasterPlayback();
    const groups = placed.filter((img) => img.anim.frames.length > 1 &&
      (checkedGroups.size > 1 ? checkedGroups.has(img.id) : img.id === id));
    if (!groups.length) return;
    const now = performance.now();
    for (const img of groups) {
      let clock = groupPlayback.get(img.id);
      if (!clock) {
        clock = new Timeline(img.anim.loop ? Infinity : sequenceDurationMs(img.anim) / 1000);
        groupPlayback.set(img.id, clock);
      }
      clock.play(now);
    }
    syncUi();
    requestDraw();
  };

  const pauseGroups = (id?: number) => {
    const together = id !== undefined && checkedGroups.size > 1 && checkedGroups.has(id);
    for (const [groupId, clock] of groupPlayback) {
      if (id === undefined || groupId === id || (together && checkedGroups.has(groupId))) clock.pause();
    }
    syncUi();
    requestDraw();
  };

  const displayedFrame = (img: PlacedImage) => {
    const clock = groupPlayback.get(img.id);
    if (clock) return frameAtTime(img.anim, clock.currentTime);
    return img.id === selectedId ? scenePreviewFrame() : undefined;
  };

  const selectPreviewFrame = (id: number) => {
    leaveMasterPlayback();
    if (selectedId !== null) groupPlayback.delete(selectedId);
    previewFrameId = id;
    syncUi();
    requestDraw();
  };

  const reorderFrames = (from: number, to: number, img = selectedImage()) => {
    if (!img || from === to) return;
    moveFrame(img.anim, from, to);
    syncUi();
    requestDraw();
  };

  const displayImage = (img: PlacedImage): PlacedImage => {
    const frame = displayedFrame(img);
    if (!frame) return img;
    return {
      ...img,
      pos: { x: img.pos.x + frame.offsetX, y: img.pos.y + frame.offsetY },
      pivot: { x: img.pivot.x + frame.offsetX, y: img.pivot.y + frame.offsetY },
      anim: { frames: [frame], loop: false },
    };
  };

  const displayImages = () => mode === "scene" && !masterActive ? placed.map(displayImage) : placed;

  // Selected position keyframe of the currently selected object (Animation mode).
  let selectedKeyId: number | null = null;
  let selectedCameraKeyId: number | null = null;
  const selectedKey = (): Keyframe | null => {
    if (selectedKeyId === null) return null;
    return selectedImage()?.track.keyframes.find((k) => k.id === selectedKeyId) ?? null;
  };
  const selectKeyframe = (keyId: number | null) => {
    selectedKeyId = keyId;
    syncUi();
    requestDraw();
  };

  const layersPanel = createLayersPanel({
    onToggleVisibility: (id) => {
      const img = placed.find((item) => item.id === id);
      if (!img) return;
      img.hidden = !img.hidden || undefined;
      syncUi();
      requestDraw();
    },
    onAddLayer: () => {
      importRequest = { target: null };
      fileInput.click();
    },
    onPlay: playGroups,
    onPause: pauseGroups,
    onToggleBackground: () => {
      const img = selectedImage();
      if (!img || img.anim.frames.length !== 1) return;
      const enable = !img.background;
      for (const item of placed) item.background = item === img && enable || undefined;
      if (enable) {
        placed.splice(placed.indexOf(img), 1);
        placed.unshift(img);
        checkedGroups.delete(img.id);
        groupPlayback.delete(img.id);
      }
      syncUi();
      requestDraw();
    },
    onTogglePlaybackGroup: (id, checked) => {
      if (checked) checkedGroups.add(id);
      else checkedGroups.delete(id);
      syncUi();
      requestDraw();
    },
    onSelect: (id) => {
      selectedId = id;
      syncUi();
      requestDraw();
    },
    onReorder: (from, to) => {
      if (placed[from]?.background) return;
      const [img] = placed.splice(from, 1);
      if (img) placed.splice(Math.max(placed[0]?.background ? 1 : 0, to), 0, img);
      syncUi();
      requestDraw();
    },
  });

  // Frames panel: sequence editor for the object selected in Layers.
  const framesPanel = createFramesPanel({
    onPreviewFrame: selectPreviewFrame,
    onAddFrame: () => {
      if (selectedImage()?.background) return;
      importRequest = { target: selectedImage() };
      fileInput.click(); // reuse the existing import mechanism
    },
    onSetDuration: (frameIndex, ms) => {
      const img = selectedImage();
      const frame = img?.anim.frames[frameIndex];
      if (!frame) return;
      if (img) groupPlayback.delete(img.id);
      frame.durationMs = ms;
      syncUi();
      requestDraw();
    },
    onSetOffset: (frameIndex, axis, value) => {
      const img = selectedImage();
      const frame = img?.anim.frames[frameIndex];
      if (!frame) return;
      if (axis === "x") frame.offsetX = value;
      else frame.offsetY = value;
      syncUi();
      requestDraw();
    },
    onReorder: reorderFrames,
    onRemove: (frameIndex) => {
      const img = selectedImage();
      if (!img || img.anim.frames.length <= 1) return;
      removeFrame(img.anim, frameIndex);
      syncUi();
      requestDraw();
    },
    onToggleLoop: () => {
      const img = selectedImage();
      if (!img) return;
      groupPlayback.delete(img.id);
      img.anim.loop = !img.anim.loop;
      syncUi();
      requestDraw();
    },
    // Position keyframes of the selected object.
    onAddKeyframe: () => {
      const img = selectedImage();
      if (!img) return;
      const key = addKeyframe(img.track, img, timeline.currentTime);
      selectedKeyId = null; // a new key is stored at the base position
      selectKeyframe(key.id);
    },
    onSelectKeyframe: (keyId) => {
      selectKeyframe(keyId);
    },
    onSetKeyCoordinate: (keyId, axis, value) => {
      const img = selectedImage();
      const key = img?.track.keyframes.find((k) => k.id === keyId);
      if (!img || !key) return;
      // Same mechanism as dragging: a scene-space delta applied to the key.
      const dx = axis === "x" ? value - key.x : 0;
      const dy = axis === "y" ? value - key.y : 0;
      translateDisplayed(img, dx, dy, key, true);
      syncUi();
      requestDraw();
    },
    onRemoveKeyframe: (keyId) => {
      const img = selectedImage();
      if (!img) return;
      removeKeyframe(img.track, keyId);
      if (selectedKeyId === keyId) selectKeyframe(null);
      else syncUi();
      requestDraw();
    },
    // Rotation keyframes of the selected object: an independent track that
    // reuses the same time mechanism. Editing a key never touches the base
    // img.rotation parameter (Scene-mode data).
    onAddRotationKeyframe: () => {
      const img = selectedImage();
      if (!img) return;
      addRotationKeyframe(img.rotTrack, img, timeline.currentTime);
      syncUi();
      requestDraw();
    },
    onSetRotationKeyValue: (keyId, degrees) => {
      const img = selectedImage();
      const key = img?.rotTrack.keys.find((k) => k.id === keyId);
      if (!key) return;
      key.value = degrees;
      syncUi();
      requestDraw();
    },
    onRemoveRotationKeyframe: (keyId) => {
      const img = selectedImage();
      if (!img) return;
      removeRotationKeyframe(img.rotTrack, keyId);
      syncUi();
      requestDraw();
    },
    // Scale keyframes of the selected object: a third independent track over
    // the same mechanism. Values are percents of the base display size; the
    // base width/height themselves are never modified by playback.
    onAddScaleKeyframe: () => {
      const img = selectedImage();
      if (!img) return;
      addScaleKeyframe(img.scaleTrack, img, timeline.currentTime);
      syncUi();
      requestDraw();
    },
    onSetScaleKeyValue: (keyId, percent) => {
      const img = selectedImage();
      const key = img?.scaleTrack.keys.find((k) => k.id === keyId);
      if (!key) return;
      key.value = Math.max(1, percent);
      syncUi();
      requestDraw();
    },
    onRemoveScaleKeyframe: (keyId) => {
      const img = selectedImage();
      if (!img) return;
      removeScaleKeyframe(img.scaleTrack, keyId);
      syncUi();
      requestDraw();
    },
    // Opacity keyframes of the selected object: a fourth independent track over
    // the same interpolation mechanism. Values are percents (0..100); editing a
    // key never touches the base img.opacity parameter (Scene-mode data), and
    // opacity composes with position/rotation/scale/frame animation.
    onAddOpacityKeyframe: () => {
      const img = selectedImage();
      if (!img) return;
      addOpacityKeyframe(img.opacityTrack, img, timeline.currentTime);
      syncUi();
      requestDraw();
    },
    onSetOpacityKeyValue: (keyId, percent) => {
      const img = selectedImage();
      const key = img?.opacityTrack.keys.find((k) => k.id === keyId);
      if (!key) return;
      key.value = Math.min(Math.max(percent, 0), 100);
      syncUi();
      requestDraw();
    },
    onRemoveOpacityKeyframe: (keyId) => {
      const img = selectedImage();
      if (!img) return;
      removeOpacityKeyframe(img.opacityTrack, keyId);
      syncUi();
      requestDraw();
    },
    onAddCameraPositionKeyframe: () => {
      selectedCameraKeyId = addCameraPositionKeyframe(
        scene.cameraTrack, scene.frameCenter, timeline.currentTime
      ).id;
      syncUi();
    },
    onSelectCameraPositionKeyframe: (keyId) => {
      selectedCameraKeyId = keyId;
      syncUi();
    },
    onSetCameraKeyCoordinate: (keyId, axis, value) => {
      const key = scene.cameraTrack.keyframes.find((key) => key.id === keyId);
      if (!key) return;
      key[axis] = value;
      syncUi();
    },
    onRemoveCameraPositionKeyframe: (keyId) => {
      removeCameraPositionKeyframe(scene.cameraTrack, keyId);
      if (selectedCameraKeyId === keyId) selectedCameraKeyId = null;
      syncUi();
    },
    onAddCameraZoomKeyframe: () => {
      addCameraZoomKeyframe(scene.cameraZoomTrack, timeline.currentTime);
      syncUi();
    },
    onSetCameraZoomKeyValue: (keyId, percent) => {
      const key = scene.cameraZoomTrack.keys.find((key) => key.id === keyId);
      if (!key) return;
      key.value = Math.max(1, percent);
      syncUi();
    },
    onRemoveCameraZoomKeyframe: (keyId) => {
      removeCameraZoomKeyframe(scene.cameraZoomTrack, keyId);
      syncUi();
    },
    // Cyclic playback toggle per keyframe track. Each track keeps its own
    // independent loop flag and cycle length (first..last key over the shared
    // scene clock); toggling one never affects the others or base parameters.
    onToggleTrackLoop: (track) => {
      if (track === "camera-position" || track === "camera-zoom") {
        const cameraTrack = track === "camera-position" ? scene.cameraTrack : scene.cameraZoomTrack;
        cameraTrack.loop = !cameraTrack.loop;
        syncUi();
        return;
      }
      const img = selectedImage();
      if (!img) return;
      if (track === "position") img.track.loop = !img.track.loop;
      else if (track === "rotation") img.rotTrack.loop = !img.rotTrack.loop;
      else if (track === "scale") img.scaleTrack.loop = !img.scaleTrack.loop;
      else img.opacityTrack.loop = !img.opacityTrack.loop;
      syncUi();
      requestDraw();
    },
  });

  const groupNameLabel = document.createElement("label");
  groupNameLabel.className = "group-name";
  const groupNameText = document.createElement("span");
  localize(groupNameText, "textContent", "Group name");
  const groupName = document.createElement("input");
  groupName.type = "text";
  groupName.addEventListener("change", () => {
    const img = selectedImage();
    if (!img || !isEditingObject()) return;
    img.name = groupName.value.trim() || undefined;
    syncUi();
  });
  groupNameLabel.append(groupNameText, groupName);
  const objectTools = document.createElement("div");
  objectTools.className = "object-tools";
  const numericTool = (label: string, update: (img: PlacedImage, value: number) => void) => {
    const wrapper = document.createElement("label");
    const text = document.createElement("span");
    localize(text, "textContent", label);
    const input = document.createElement("input");
    input.type = "number";
    input.addEventListener("change", () => {
      const img = selectedImage();
      if (img && isEditingObject() && input.value !== "" && Number.isFinite(input.valueAsNumber)) {
        update(img, input.valueAsNumber);
      }
      syncUi();
      requestDraw();
    });
    wrapper.append(text, input);
    objectTools.append(wrapper);
    return input;
  };
  const rotationInput = numericTool("Rotation (°)", (img, value) => { img.rotation = value; });
  const opacityInput = numericTool("Opacity (%)", (img, value) => {
    img.opacity = Math.min(100, Math.max(0, value));
  });
  opacityInput.min = "0";
  opacityInput.max = "100";
  const offsetLabel = document.createElement("label");
  offsetLabel.className = "frame-offset-toggle";
  const offsetToggle = document.createElement("input");
  offsetToggle.type = "checkbox";
  offsetToggle.addEventListener("change", syncFrameArrangement);
  const offsetText = document.createElement("span");
  localize(offsetText, "textContent", "Move only this frame");
  offsetLabel.append(offsetToggle, offsetText);
  objectTools.append(offsetLabel);
  const inspector = document.createElement("aside");
  inspector.className = "object-inspector";
  inspector.append(groupNameLabel, objectTools);
  sidePanels.append(layersPanel.element, inspector);

  function syncFrameArrangement() {
    syncUi();
    requestDraw();
  }
  body.append(sidePanels);

  // --- Clean frame preview (Preview button) --------------------------------
  // A modal overlay over the workspace showing only what is inside the camera
  // frame, with all editor overlays hidden. It reads the very same Scene /
  // Camera / Timeline / placed images and drives playback through the shared
  // Timeline clock — no second animation mechanism or scene model. Opening or
  // closing it never modifies the composition.

  const closePreview = () => {
    if (!preview) return;
    // Pause first so no rAF loop keeps ticking after the overlay is gone.
    timeline.pause();
    preview.element.remove();
    preview.destroy();
    preview = null;
    previewButton.classList.remove("active");
    syncUi();
    requestDraw();
  };

  const openPreview = () => {
    for (const clock of groupPlayback.values()) clock.pause();
    if (preview) return;
    // Freeze any running editor playback; the preview starts from a paused
    // shared clock at the current time (the time itself is not reset).
    timeline.pause();
    preview = openFramePreview({
      getScene: () => scene,
      camera,
      timeline,
      images: placed,
      onClose: closePreview,
    });
    root.append(preview.element);
    previewButton.classList.add("active");
  };

  previewButton.addEventListener("click", () => {
    if (preview) closePreview();
    else openPreview();
  });

  // Single point of truth for selection/mode-dependent UI (buttons + list highlight).
  const syncUi = () => {
    recordEdit();
    const animating = mode === "animation";
    const editable = mode === "scene";
    duplicateButton.disabled = !editable || selectedImage() === null;
    animationTools.hidden = !animating;
    if (editingObjectId !== selectedId) {
      editingObjectId = null;
      offsetToggle.checked = false;
    }
    const editingObject = isEditingObject();
    inspector.hidden = !editingObject;
    objectTools.hidden = !editingObject;
    if (editingObject) {
      const img = selectedImage();
      if (img) {
        rotationInput.value = String(img.rotation);
        opacityInput.value = String(img.opacity);
        offsetLabel.hidden = img.anim.frames.length < 2;
      }
    }
    if (editingObject && document.activeElement !== groupName) {
      const img = selectedImage();
      groupName.value = img?.name || img?.source.name || "";
    }
    for (const id of groupPlayback.keys()) {
      if (!placed.some((img) => img.id === id && img.anim.frames.length > 1)) groupPlayback.delete(id);
    }
    layersPanel.refresh(placed, mode === "camera" ? null : selectedId,
      editable, checkedGroups,
      activePlaybackIds());
    if (animating) framesPanel.refresh(placed, selectedImage()?.background ? null : selectedId);
    refreshFrameTracks();
    framesPanel.setSelectedKey(selectedKeyId);
    framesPanel.setCameraData(animating && selectedId === null ? {
      positionKeys: scene.cameraTrack.keyframes,
      zoomKeys: scene.cameraZoomTrack.keys,
      positionLoop: scene.cameraTrack.loop,
      zoomLoop: scene.cameraZoomTrack.loop,
    } : null);
    framesPanel.setSelectedCameraKey(selectedCameraKeyId);
    if (!animating) keyOverlay.style.display = "none";
    else requestDraw(); // overlay (ghost + diamond) is rebuilt inside draw()
  };

  // Timeline strip lives below the canvas, visible in Animation mode only.
  const timelineUI = createTimelineUI(timeline);
  const timelineDock = document.createElement("section");
  timelineDock.className = "timeline-dock";
  localize(timelineDock, "aria-label", "Timeline");
  const trackList = document.createElement("div");
  trackList.className = "frame-track-list";
  root.addEventListener("pointerdown", (event) => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && trackList.contains(focused) &&
      event.target instanceof Node && !trackList.contains(event.target)) focused.blur();
  });
  const animationTools = document.createElement("div");
  animationTools.className = "animation-tools";
  animationTools.append(timelineUI.element, framesPanel.element);
  const cameraTimes = () => [...new Set([
    ...scene.cameraTrack.keyframes.map((key) => key.time),
    ...scene.cameraZoomTrack.keys.map((key) => key.time),
  ])].sort((first, second) => first - second);
  const cameraDuration = (keys: number[]) => placed.reduce((duration, image) =>
    Math.max(duration, sequenceDurationMs(image.anim) / 1000), Math.max(timeline.duration, ...keys));
  const cameraStrip = createCameraStrip({
    seek: (time) => {
      const clock = masterActive ? masterClock : captureClock;
      clock.pause();
      clock.setDuration(cameraDuration(cameraTimes()));
      clock.seek(time);
      cameraDraft = null;
      requestDraw();
    },
    togglePlayback: () => {
      if (masterClock.playing) {
        masterClock.pause();
        requestDraw();
        return;
      }
      leaveMasterPlayback();
      if (captureClock.playing) captureClock.pause();
      else {
        const keys = cameraTimes();
        if (keys.length < 2) return;
        captureClock.setDuration(keys[keys.length - 1]);
        cameraDraft = null;
        captureClock.play();
      }
      requestDraw();
    },
    addKey: () => {
      const time = cameraTime();
      const pose = cameraPose();
      const position = addCameraPositionKeyframe(scene.cameraTrack, scene.frameCenter, time);
      const zoom = addCameraZoomKeyframe(scene.cameraZoomTrack, time);
      position.x = pose.x;
      position.y = pose.y;
      zoom.value = pose.zoom * 100;
      cameraDraft = null;
      syncUi();
      requestDraw();
    },
    removeKey: () => {
      const time = cameraTime();
      const position = scene.cameraTrack.keyframes.find((key) => Math.abs(key.time - time) < 0.0001);
      const zoom = scene.cameraZoomTrack.keys.find((key) => Math.abs(key.time - time) < 0.0001);
      if (position) removeCameraPositionKeyframe(scene.cameraTrack, position.id);
      if (zoom) removeCameraZoomKeyframe(scene.cameraZoomTrack, zoom.id);
      cameraDraft = null;
      syncUi();
      requestDraw();
    },
  });
  const cameraStripCtx = cameraStrip.canvas.getContext("2d");
  timelineDock.append(cameraStrip.element, trackList, animationTools);
  root.append(timelineDock);

  const frameStrips = new Map<number, ReturnType<typeof createFrameStrip>>();
  function refreshFrameTracks() {
    trackList.hidden = mode !== "scene";
    if (mode !== "scene") return;
    const tracks = placed.filter((img) => !img.background).reverse();
    const ids = new Set(tracks.map((img) => img.id));
    for (const [id, strip] of frameStrips) {
      if (ids.has(id)) continue;
      strip.element.remove();
      frameStrips.delete(id);
    }
    for (const [index, img] of tracks.entries()) {
      const current = () => placed.find((item) => item.id === img.id);
      let strip = frameStrips.get(img.id);
      if (!strip) {
        strip = createFrameStrip({
          onPreview: (id) => {
            selectedId = img.id;
            selectPreviewFrame(id);
          },
          onArrange: () => {
            const target = current();
            if (!target) return;
            if (isEditingObject() && editingObjectId === target.id && offsetToggle.checked) {
              offsetToggle.checked = false;
              syncUi();
              requestDraw();
              return;
            }
            openObjectTools(target);
            offsetToggle.checked = true;
            syncUi();
          },
          onAddFrames: () => {
            const target = current();
            if (!target) return;
            importRequest = { target };
            fileInput.click();
          },
          onToggleLoop: () => {
            const target = current();
            if (!target) return;
            groupPlayback.delete(target.id);
            target.anim.loop = !target.anim.loop;
            syncUi();
            requestDraw();
          },
          onReorder: (from, to) => reorderFrames(from, to, current() ?? null),
          onResize: (durations) => {
            const target = current();
            if (!target) return;
            groupPlayback.delete(target.id);
            for (const frame of target.anim.frames) {
              const duration = durations.get(frame.id);
              if (duration !== undefined) frame.durationMs = duration;
            }
            syncUi();
            requestDraw();
          },
        });
        frameStrips.set(img.id, strip);
      }
      if (trackList.children[index] !== strip.element) {
        trackList.insertBefore(strip.element, trackList.children[index] ?? null);
      }
      strip.refresh(img, img.id === selectedId ? scenePreviewFrame()?.id : undefined,
        editingObjectId === img.id && offsetToggle.checked);
    }
  }

  duplicateButton.addEventListener("click", () => {
    const img = selectedImage();
    if (!img) return;
    const copy = duplicateImage(img);
    placed.push(copy); // duplicates go above existing images
    selectedId = copy.id;
    syncUi();
    requestDraw();
  });

  saveProjectButton.addEventListener("click", () => {
    downloadProject({ scene, camera, timeline, images: placed });
  });

  projectFileInput.addEventListener("change", async () => {
    const [file] = Array.from(projectFileInput.files ?? []);
    projectFileInput.value = "";
    if (!file) return;
    try {
      const loaded = await loadProjectFromFile(file);
      // Success path: full replacement of the composition happens here, after
      // all data (including embedded images) has been validated & decoded.
      scene = loaded.scene;
      leaveMasterPlayback();
      captureClock.stop();
      cameraDraft = null;
      placed.length = 0;
      placed.push(...loaded.images);
      const background = placed.find((img) => img.background);
      if (background) {
        for (const img of placed) if (img !== background) img.background = undefined;
        placed.splice(placed.indexOf(background), 1);
        placed.unshift(background);
      }
      restoringHistory = true;
      try {
        timeline.stop();
        timeline.setDuration(loaded.duration);
      } finally {
        restoringHistory = false;
      }
      selectedId = null;
      editingObjectId = null;
      previewFrameId = null;
      checkedGroups.clear();
      stopGroupPlayback();
      selectedKeyId = null;
      selectedCameraKeyId = null;
      syncUi();
      requestDraw();
    } catch (err) {
      // Any error leaves the current composition untouched.
      window.alert(translate("Could not load project: {0}", (err as Error).message));
    }
  });

  let raf = 0;
  type DragMode = "none" | "capture-frame" | "image" | "resize" | "key";
  let dragMode: DragMode = "none";
  let draggedImage: PlacedImage | null = null;
  let draggedFrame: AnimFrame | undefined;
  let resizeCorner: Corner | null = null;
  let lastPointer: { x: number; y: number } | null = null;
  // The position keyframe being dragged in Animation mode (body or diamond):
  // captured at pointerdown so changing the selection mid-drag cannot redirect
  // the delta to another key.
  let draggedKey: Keyframe | null = null;

  const requestDraw = () => {
    if (raf) return;
    raf = requestAnimationFrame(drawFrame);
  };

  // Single rAF loop: advances the wall-clock-based timeline every frame, so
  // playback speed is independent of performance / refresh rate.
  const drawFrame = (now: number) => {
    raf = 0;
    timeline.tick(now);
    captureClock.tick(now);
    masterClock.tick(now);
    let groupEnded = false;
    for (const clock of groupPlayback.values()) {
      if (!clock.playing) continue;
      clock.tick(now);
      if (!clock.playing) groupEnded = true;
    }
    if (groupEnded) syncUi();
    draw();
    recording?.draw(scene, displayImages(), sceneTime(), sceneAnimating(), now, captureFrame());
    if (timeline.playing || captureClock.playing || masterClock.playing || activePlaybackIds().size || recording) {
      requestDraw();
    }
  };

  let lastDuration = timeline.duration;
  let lastLoop = timeline.loop;
  const unsubscribeTimeline = timeline.subscribe(() => {
    if (timeline.duration !== lastDuration || timeline.loop !== lastLoop) {
      lastDuration = timeline.duration;
      lastLoop = timeline.loop;
      recordEdit();
    }
    if (mode === "animation") requestDraw();
  });

  const draw = () => {
    if (!ctx) return;
    const rect = viewport.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.fit(scene, w, h);
    const origin = camera.sceneToScreen({ x: 0, y: 0 });
    camera.setTransform(camera.getScale() * sceneZoom,
      w / 2 + (origin.x - w / 2) * sceneZoom + sceneOffset.x,
      h / 2 + (origin.y - h / 2) * sceneZoom + sceneOffset.y);
    const keys = cameraTimes();
    cameraStrip.refresh(masterActive ? masterClock.playing : captureClock.playing,
      cameraTime(), cameraDuration(keys), keys);
    const playing = String(masterClock.playing);
    if (scenePlayButton.dataset.playing !== playing) {
      scenePlayButton.dataset.playing = playing;
      scenePlayButton.textContent = masterClock.playing ? "❚❚" : "▶";
      const label = masterClock.playing ? "Pause scene" : "Play scene";
      localize(scenePlayButton, "aria-label", label);
      localize(scenePlayButton, "title", label);
    }

    const animating = sceneAnimating();
    const movingImage = dragMode === "image";
    const selId = !masterActive && !movingImage && (animating || isEditingObject()) ? selectedId : null;
    const images = displayImages();
    renderScene(
      ctx,
      scene,
      camera,
      w,
      h,
      images,
      selId,
      false,
      sceneTime(),
      animating
    );
    drawCaptureGuide(w, h);
    if (cameraStripCtx) {
      const frame = captureFrame();
      const scale = Math.min(360 / frame.w, 200 / frame.h);
      const width = Math.max(1, Math.round(frame.w * scale));
      const height = Math.max(1, Math.round(frame.h * scale));
      if (cameraStrip.canvas.width !== width) cameraStrip.canvas.width = width;
      if (cameraStrip.canvas.height !== height) cameraStrip.canvas.height = height;
      renderFramedScene(cameraStripCtx, scene, previewCamera, images, frame,
        width, height, sceneTime(), animating);
    }

    const frameImage = !masterActive && isEditingObject() && !preview && !movingImage && !selectedImage()?.hidden ? selectedImage() : null;
    frameSwitcher.hidden = !frameImage || frameImage.anim.frames.length < 2;
    if (frameImage && !frameSwitcher.hidden) {
      const displayed = displayImage(frameImage);
      const corners = CORNER_LIST.map((corner) =>
        camera.sceneToScreen(displayCornerPos(displayed, corner, 0, false)));
      const left = Math.min(...corners.map((corner) => corner.x));
      const right = Math.max(...corners.map((corner) => corner.x));
      const top = Math.min(...corners.map((corner) => corner.y));
      frameSwitcher.style.left = `${Math.min(Math.max((left + right) / 2, 62), w - 62)}px`;
      frameSwitcher.style.top = `${Math.max(4, top - frameSwitcher.offsetHeight - 8)}px`;
      const index = frameImage.anim.frames.findIndex((frame) => frame.id === displayedFrame(frameImage)?.id);
      const count = `${index + 1} / ${frameImage.anim.frames.length}`;
      if (frameCounter.textContent !== count) frameCounter.textContent = count;
    }

    // Selected keyframe: ghost outline at its stored coordinates + draggable diamond.
    const img = mode === "animation" && !masterActive ? selectedImage() : null;
    const key = img ? selectedKey() : null;
    const scale = camera.getScale();
    for (const el of Array.from(keyOverlay.children)) {
      if (el !== keyHandle) el.remove();
    }
    if (img && !img.hidden && key && !movingImage) {
      const ktl = camera.sceneToScreen({ x: key.x, y: key.y });
      const s = displayScale(img, timeline.currentTime, true);
      const ghost = document.createElement("div");
      ghost.className = "key-ghost";
      ghost.style.left = `${ktl.x}px`;
      ghost.style.top = `${ktl.y}px`;
      ghost.style.width = `${img.width * s * scale}px`;
      ghost.style.height = `${img.height * s * scale}px`;
      keyOverlay.append(ghost);
      keyOverlay.style.display = "";
      keyHandle.style.display = "";
      keyHandle.style.left = `${ktl.x}px`;
      keyHandle.style.top = `${ktl.y}px`;
    } else {
      keyOverlay.style.display = "none";
      keyHandle.style.display = "none";
    }

    bindTimelineTrack();
    renderKeyMarkers();
  };

  const pointerScenePos = (e: MouseEvent) => {
    const rect = canvas.getBoundingClientRect();
    return camera.screenToScene({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const pointerScreenPos = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  viewport.addEventListener("wheel", (event) => {
    if (preview || dragMode !== "none") return;
    event.preventDefault();
    const bounds = viewport.getBoundingClientRect();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
    const zoom = Math.max(0.5, Math.min(12, sceneZoom * Math.exp(-event.deltaY * units * 0.002)));
    const ratio = zoom / sceneZoom;
    const x = event.clientX - bounds.left - bounds.width / 2;
    const y = event.clientY - bounds.top - bounds.height / 2;
    sceneOffset = {
      x: x + (sceneOffset.x - x) * ratio,
      y: y + (sceneOffset.y - y) * ratio,
    };
    sceneZoom = zoom;
    requestDraw();
  }, { passive: false });

  const basePointerPosition = (event: PointerEvent) => {
    const point = pointerScenePos(event);
    const frame = draggedImage && mode === "scene" ? displayedFrame(draggedImage) : undefined;
    return { x: point.x - (frame?.offsetX ?? 0), y: point.y - (frame?.offsetY ?? 0) };
  };

  const cameraBounds = () => {
    const frame = captureFrame();
    const topLeft = camera.sceneToScreen(frame);
    const bottomRight = camera.sceneToScreen({ x: frame.x + frame.w, y: frame.y + frame.h });
    return { topLeft, bottomRight };
  };

  const captureHandle = (screen: { x: number; y: number }) => {
    const { topLeft, bottomRight } = cameraBounds();
    const edges = [
      Math.abs(screen.x - topLeft.x), Math.abs(screen.x - bottomRight.x),
      Math.abs(screen.y - topLeft.y), Math.abs(screen.y - bottomRight.y),
    ];
    const nearX = Math.min(edges[0], edges[1]) <= FRAME_EDGE_HIT;
    const nearY = Math.min(edges[2], edges[3]) <= FRAME_EDGE_HIT;
    if (nearX && nearY) return "resize";
    if (nearX && screen.y >= topLeft.y && screen.y <= bottomRight.y ||
      nearY && screen.x >= topLeft.x && screen.x <= bottomRight.x) return "move";
    return null;
  };

  function drawCaptureGuide(width: number, height: number) {
    if (!ctx) return;
    const { topLeft, bottomRight } = cameraBounds();
    const frameWidth = bottomRight.x - topLeft.x;
    const frameHeight = bottomRight.y - topLeft.y;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(topLeft.x, topLeft.y, frameWidth, frameHeight);
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fill("evenodd");
    ctx.strokeStyle = ctx.fillStyle = "#ffcf74";
    ctx.lineWidth = 2;
    ctx.strokeRect(topLeft.x, topLeft.y, frameWidth, frameHeight);
    for (const x of [topLeft.x, bottomRight.x]) {
      for (const y of [topLeft.y, bottomRight.y]) ctx.fillRect(x - 4, y - 4, 8, 8);
    }
    ctx.restore();
  }

  const openObjectTools = (img: PlacedImage) => {
    if (mode !== "scene" || preview) return;
    leaveMasterPlayback();
    const frame = displayedFrame(img);
    groupPlayback.delete(img.id);
    selectedId = editingObjectId = img.id;
    previewFrameId = frame?.id ?? null;
    offsetToggle.checked = false;
    syncUi();
    requestDraw();
  };

  canvas.addEventListener("dblclick", (event) => {
    if (mode !== "scene" || preview || masterClock.playing) return;
    const hit = hitTestImage(displayImages(), pointerScenePos(event), timeline.currentTime, false);
    if (hit) openObjectTools(hit);
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (!ctx || preview || e.button !== 0) return;
    const p = pointerScenePos(e);
    const screen = pointerScreenPos(e);

    const cameraHandle = captureHandle(screen);
    if (cameraHandle) {
      leaveMasterPlayback();
      captureClock.pause();
      cameraDraft = cameraPose();
      resizingCamera = cameraHandle === "resize";
      dragMode = "capture-frame";
      lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add(resizingCamera ? "resize-hover" : "frame-dragging");
      requestDraw();
      return;
    }

    if (mode === "camera" || masterClock.playing) return;
    leaveMasterPlayback();

    const sel = selectedImage();

    // In Animation mode interaction follows the displayed (interpolated)
    // geometry; in Scene mode there is no animation applied (animate=false).
    const animate = mode === "animation";
    const key = animate ? selectedKey() : null;

    // Priority: corner handles of the selection -> image body.
    const displayed = sel && !sel.hidden ? displayImage(sel) : null;
    const handle = displayed && (animate || isEditingObject())
      ? hitTestHandle(camera, displayed, screen, timeline.currentTime, animate) : null;
    if (handle) {
      dragMode = "resize";
      draggedImage = sel;
      resizeCorner = handle;
    } else {
      const hit = hitTestImage(displayImages(), p, timeline.currentTime, animate);
      if (hit) {
        // Dragging moves position data through one mechanism (translateDisplayed):
        // base coordinates in Scene mode, the selected keyframe's coordinates in
        // Animation mode. Without a selected position keyframe dragging is disabled.
        const draggable =
          !animate || (hit.id === selectedId && key !== null);
        if (draggable) {
          dragMode = "image";
          draggedImage = placed.find((img) => img.id === hit.id) ?? null;
          if (draggedImage && hit.id === editingObjectId && isEditingObject() &&
            offsetToggle.checked && draggedImage.anim.frames.length > 1) {
            draggedFrame = displayedFrame(draggedImage) ?? undefined;
            if (draggedFrame) {
              groupPlayback.delete(draggedImage.id);
              previewFrameId = draggedFrame.id;
            }
          }
          draggedKey = animate ? key : null; // one mechanism: key delta or base pos delta
          selectedId = hit.id;
        } else {
          dragMode = "none";
        }
      } else {
        dragMode = "none";
        selectedId = null;
      }
    }

    if (dragMode !== "none") {
      lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    }
    canvas.classList.toggle("image-dragging", dragMode === "image");
    syncUi();
    requestDraw();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!ctx) return;
    if (dragMode !== "none" && lastPointer) {
      const scale = camera.getScale();
      const dx = (e.clientX - lastPointer.x) / scale;
      const dy = (e.clientY - lastPointer.y) / scale;
      if (dragMode === "capture-frame" && cameraDraft) {
        if (resizingCamera) {
          const point = pointerScenePos(e);
          const zoom = Math.max(
            Math.abs(point.x - cameraDraft.x) * 2 / scene.frameWidth,
            Math.abs(point.y - cameraDraft.y) * 2 / scene.frameHeight,
          );
          cameraDraft.zoom = Math.max(0.05, Math.min(5, zoom));
        } else {
          cameraDraft.x += dx;
          cameraDraft.y += dy;
        }
      } else if (dragMode === "image" && draggedImage) {
        // Single coordinate-change mechanism for both modes: Scene moves the
        // base pos; Animation moves the captured keyframe's coordinates.
        if (draggedFrame) {
          draggedFrame.offsetX += dx;
          draggedFrame.offsetY += dy;
        } else {
          translateDisplayed(draggedImage, dx, dy, draggedKey, mode === "animation");
        }
        if (mode === "animation") {
          framesPanel.refresh(placed, selectedId); // sync X/Y inputs with the drag
        }
      } else if (dragMode === "resize" && draggedImage && resizeCorner) {
        resizeImagePreservingAspect(draggedImage, resizeCorner, basePointerPosition(e));
      }
      lastPointer = { x: e.clientX, y: e.clientY };
      requestDraw();
    } else {
      const p = pointerScenePos(e);
      const screen = pointerScreenPos(e);
      const cameraHandle = captureHandle(screen);
      if (cameraHandle) {
        canvas.classList.toggle("resize-hover", cameraHandle === "resize");
        canvas.classList.toggle("frame-hover", cameraHandle === "move");
        canvas.classList.remove("image-hover");
        return;
      }
      if (mode !== "scene" || masterActive) {
        canvas.classList.remove("resize-hover", "image-hover", "frame-hover");
        return;
      }
      const sel = selectedImage();
      // Only Scene mode reaches this branch; animation is never applied here.
      const overHandle = sel && !sel.hidden && isEditingObject()
        ? hitTestHandle(camera, displayImage(sel), screen, timeline.currentTime, false) !== null : false;
      canvas.classList.remove("frame-hover");
      canvas.classList.toggle("resize-hover", overHandle);
      canvas.classList.toggle(
        "image-hover",
        !overHandle && hitTestImage(displayImages(), p, timeline.currentTime, false) !== null
      );
    }
  });

  const endDrag = (e: PointerEvent) => {
    const movedFrame = draggedFrame !== undefined;
    dragMode = "none";
    draggedImage = null;
    draggedFrame = undefined;
    draggedKey = null;
    resizeCorner = null;
    resizingCamera = false;
    lastPointer = null;
    canvas.classList.remove("frame-dragging", "image-dragging");
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (movedFrame) syncUi();
    else recordEdit();
    requestDraw();
  };

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  // --- Keyframe editing in Animation mode ---------------------------------
  // Drag the diamond to move the selected keyframe's coordinates through the
  // same translateDisplayed mechanism as body dragging and numeric editing.
  // The object's base position (Scene-mode data) is never modified by this.
  keyHandle.addEventListener("pointerdown", (e) => {
    const key = mode === "animation" ? selectedKey() : null;
    if (!key) return;
    e.preventDefault();
    e.stopPropagation();
    dragMode = "key";
    draggedKey = key;
    lastPointer = { x: e.clientX, y: e.clientY };
    keyHandle.setPointerCapture(e.pointerId);
  });
  keyHandle.addEventListener("pointermove", (e) => {
    if (dragMode !== "key" || !lastPointer) return;
    const img = selectedImage();
    if (!img || !draggedKey) return;
    const scale = camera.getScale();
    translateDisplayed(
      img,
      (e.clientX - lastPointer.x) / scale,
      (e.clientY - lastPointer.y) / scale,
      draggedKey,
      true
    );
    lastPointer = { x: e.clientX, y: e.clientY };
    framesPanel.refresh(placed, selectedId); // sync X/Y inputs with the drag
    requestDraw();
  });
  const endKeyDrag = (e: PointerEvent) => {
    if (dragMode !== "key") return;
    dragMode = "none";
    draggedKey = null;
    lastPointer = null;
    if (keyHandle.hasPointerCapture(e.pointerId)) {
      keyHandle.releasePointerCapture(e.pointerId);
    }
    recordEdit();
  };
  keyHandle.addEventListener("pointerup", endKeyDrag);
  keyHandle.addEventListener("pointercancel", endKeyDrag);

  // Timeline markers of the selected object: click seeks, horizontal drag
  // moves the keyframe in time (coordinates stay unchanged). Position,
  // rotation and scale tracks are independent but share this interaction
  // mechanism.
  let timelineTrackEl: HTMLElement | null = null;
  let draggedTimelineKey: Keyframe | RotationKey | ScaleKey | OpacityKey | null = null;
  let draggingTrack: "position" | "rotation" | "scale" | "opacity" = "position";

  const timelineTimeFromX = (clientX: number): number => {
    if (!timelineTrackEl) return timeline.currentTime;
    const rect = timelineTrackEl.getBoundingClientRect();
    const frac = Math.min(Math.max(0, (clientX - rect.left) / rect.width), 1);
    return frac * timeline.duration;
  };

  const onTimelinePointerDown = (e: PointerEvent) => {
    if (mode !== "animation") return;
    const img = selectedImage();
    if (!img) return;
    const marker = (e.target as HTMLElement | null)?.closest?.("[data-key-id]") as HTMLElement | null;
    timeline.seek(timelineTimeFromX(e.clientX));
    if (marker) {
      const id = Number(marker.dataset.keyId);
      const track = (marker.dataset.track ?? "position") as
        | "position"
        | "rotation"
        | "scale"
        | "opacity";
      const key =
        track === "rotation"
          ? img.rotTrack.keys.find((k) => k.id === id)
          : track === "scale"
            ? img.scaleTrack.keys.find((k) => k.id === id)
            : track === "opacity"
              ? img.opacityTrack.keys.find((k) => k.id === id)
              : img.track.keyframes.find((k) => k.id === id);
      if (key) {
        draggedTimelineKey = key;
        draggingTrack = track;
        if (track === "position") selectKeyframe(id); // position keys drive the overlay
        else syncUi();
        timelineTrackEl?.setPointerCapture(e.pointerId);
      }
    }
  };
  const onTimelinePointerMove = (e: PointerEvent) => {
    if (!draggedTimelineKey || !timelineTrackEl) return;
    if (!timelineTrackEl.hasPointerCapture(e.pointerId)) return;
    const img = selectedImage()!;
    const t = timelineTimeFromX(e.clientX);
    if (draggingTrack === "rotation") {
      moveRotationKeyToTime(img.rotTrack, draggedTimelineKey as RotationKey, t, timeline.duration);
    } else if (draggingTrack === "scale") {
      moveScaleKeyToTime(img.scaleTrack, draggedTimelineKey as ScaleKey, t, timeline.duration);
    } else if (draggingTrack === "opacity") {
      moveOpacityKeyToTime(img.opacityTrack, draggedTimelineKey as OpacityKey, t, timeline.duration);
    } else {
      moveKeyframeToTime(img.track, draggedTimelineKey as Keyframe, t, timeline.duration);
    }
    framesPanel.refresh(placed, selectedId); // sync the time label while dragging
    requestDraw();
  };
  const onTimelinePointerUp = (e: PointerEvent) => {
    draggedTimelineKey = null;
    draggingTrack = "position";
    if (timelineTrackEl?.hasPointerCapture(e.pointerId)) {
      timelineTrackEl.releasePointerCapture(e.pointerId);
    }
    recordEdit();
  };

  const bindTimelineTrack = () => {
    const el = timelineUI.element.querySelector(".timeline-track") as HTMLElement | null;
    if (el === timelineTrackEl || !el) return;
    if (timelineTrackEl) {
      timelineTrackEl.removeEventListener("pointerdown", onTimelinePointerDown);
      timelineTrackEl.removeEventListener("pointermove", onTimelinePointerMove);
      timelineTrackEl.removeEventListener("pointerup", onTimelinePointerUp);
      timelineTrackEl.removeEventListener("pointercancel", onTimelinePointerUp);
    }
    timelineTrackEl = el;
    timelineTrackEl.addEventListener("pointerdown", onTimelinePointerDown);
    timelineTrackEl.addEventListener("pointermove", onTimelinePointerMove);
    timelineTrackEl.addEventListener("pointerup", onTimelinePointerUp);
    timelineTrackEl.addEventListener("pointercancel", onTimelinePointerUp);
  };
  bindTimelineTrack();

  // Render keyframe markers of the selected object inside the timeline track.
  const renderKeyMarkers = () => {
    if (!timelineTrackEl) return;
    for (const old of Array.from(timelineTrackEl.querySelectorAll(".key-marker"))) {
      old.remove();
    }
    const img = mode === "animation" ? selectedImage() : null;
    if (!img) return;
    for (const key of img.track.keyframes) {
      const marker = document.createElement("div");
      marker.className = "key-marker";
      if (key.id === selectedKeyId) marker.classList.add("selected");
      marker.dataset.keyId = String(key.id);
      marker.style.left = `${(key.time / timeline.duration) * 100}%`;
      localize(marker, "title", "Keyframe at {0}s", parseFloat(key.time.toFixed(2)));
      timelineTrackEl.append(marker);
    }
    // Rotation keys: same marker mechanism, independent track, distinct look.
    for (const key of img.rotTrack.keys) {
      const marker = document.createElement("div");
      marker.className = "key-marker rotation";
      marker.dataset.keyId = String(key.id);
      marker.dataset.track = "rotation";
      marker.style.left = `${(key.time / timeline.duration) * 100}%`;
      localize(marker, "title", "Rotation {0}° at {1}s", key.value, parseFloat(key.time.toFixed(2)));
      timelineTrackEl.append(marker);
    }
    // Scale keys: same mechanism again, third distinct look.
    for (const key of img.scaleTrack.keys) {
      const marker = document.createElement("div");
      marker.className = "key-marker scale";
      marker.dataset.keyId = String(key.id);
      marker.dataset.track = "scale";
      marker.style.left = `${(key.time / timeline.duration) * 100}%`;
      localize(marker, "title", "Scale {0}% at {1}s", key.value, parseFloat(key.time.toFixed(2)));
      timelineTrackEl.append(marker);
    }
    // Opacity keys: same marker mechanism, fourth independent track.
    for (const key of img.opacityTrack.keys) {
      const marker = document.createElement("div");
      marker.className = "key-marker opacity";
      marker.dataset.keyId = String(key.id);
      marker.dataset.track = "opacity";
      marker.style.left = `${(key.time / timeline.duration) * 100}%`;
      localize(marker, "title", "Opacity {0}% at {1}s", key.value, parseFloat(key.time.toFixed(2)));
      timelineTrackEl.append(marker);
    }
  };

  const restoreEdit = (redo: boolean) => {
    if (dragMode !== "none" || draggedTimelineKey) return;
    const snapshot = history.step(redo);
    if (!snapshot) return;
    restoringHistory = true;
    try {
      stopGroupPlayback();
      timeline.pause();
      scene = copySceneState(snapshot.scene);
      leaveMasterPlayback();
      captureClock.stop();
      cameraDraft = null;
      placed.length = 0;
      placed.push(...snapshot.images.map(copyImageState));
      timeline.setDuration(snapshot.duration);
      timeline.setLoop(snapshot.loop);
      const exists = (id: number | null) => placed.some((image) => image.id === id);
      if (!exists(selectedId)) selectedId = snapshot.selectedId;
      if (!exists(editingObjectId)) editingObjectId = null;
      if (!selectedImage()?.anim.frames.some((frame) => frame.id === previewFrameId)) previewFrameId = null;
      selectedKeyId = selectedCameraKeyId = null;
      for (const id of checkedGroups) if (!exists(id)) checkedGroups.delete(id);
      offsetToggle.checked = false;
      syncUi();
      requestDraw();
    } finally {
      restoringHistory = false;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat || e.isComposing) return;
    if (e.key === "Escape" && shortcuts.open) {
      shortcuts.open = false;
      return;
    }
    if (e.key === "Escape" && preview) {
      closePreview();
      return;
    }
    if (e.key === "Escape" && isEditingObject() && !preview) {
      editingObjectId = null;
      offsetToggle.checked = false;
      syncUi();
      requestDraw();
      return;
    }
    const target = e.target;
    const editingText = target instanceof HTMLElement && (target.isContentEditable ||
      target.matches("input:not([type=checkbox]), textarea, select"));
    const command = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (command && !preview) {
      if (e.code === "KeyS" && !e.shiftKey) {
        e.preventDefault();
        saveProjectButton.click();
      } else if (e.code === "KeyO" && !e.shiftKey) {
        e.preventDefault();
        loadProjectButton.click();
      } else if (!editingText && (e.code === "KeyZ" || (e.ctrlKey && e.code === "KeyY"))) {
        e.preventDefault();
        restoreEdit(e.shiftKey || e.code === "KeyY");
      } else if (!editingText && e.code === "KeyD" && !e.shiftKey && !duplicateButton.disabled) {
        e.preventDefault();
        duplicateButton.click();
      }
      return;
    }
    if (editingText || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!preview && (e.key === "1" || e.key === "2" || e.key === "3")) {
      setMode(e.key === "1" ? "scene" : e.key === "2" ? "camera" : "animation");
      return;
    }
    if (!preview && e.key === "0") {
      sceneZoom = 1;
      sceneOffset = { x: 0, y: 0 };
      requestDraw();
      return;
    }
    if (e.code === "KeyP") {
      previewButton.click();
      return;
    }
    if (e.key === "?" && !preview) {
      e.preventDefault();
      shortcuts.open = !shortcuts.open;
      return;
    }
    if (e.code === "Space" && !(target instanceof HTMLElement && target.closest("button, summary, input, a"))) {
      if (preview || mode === "animation") {
        e.preventDefault();
        if (timeline.playing) timeline.pause();
        else timeline.play();
      } else if (mode === "scene") {
        if (activePlaybackIds().size) {
          e.preventDefault();
          pauseGroups();
        } else {
          const id = selectedId ?? checkedGroups.values().next().value;
          if (id === undefined || id === null) return;
          e.preventDefault();
          playGroups(id);
        }
      }
      return;
    }
    if ((e.key !== "Delete" && e.key !== "Backspace") || mode !== "scene" || preview) return;
    if (target instanceof Node && trackList.contains(target)) {
      e.preventDefault();
      const activeTrack = [...frameStrips].find(([, strip]) => strip.element.contains(target));
      if (!activeTrack) return;
      const [groupId, strip] = activeTrack;
      const group = placed.find((img) => img.id === groupId);
      if (!group) return;
      const frames = group.anim.frames;
      const selectedFrames = strip.selectedFrameIds();
      const firstRemoved = frames.findIndex((frame) => selectedFrames.has(frame.id));
      if (firstRemoved < 0 || frames.every((frame) => selectedFrames.has(frame.id))) return;
      groupPlayback.delete(groupId);
      for (let index = frames.length - 1; index >= 0; index--) {
        if (selectedFrames.has(frames[index].id)) removeFrame(group.anim, index);
      }
      selectedId = groupId;
      previewFrameId = frames[Math.min(firstRemoved, frames.length - 1)].id;
      syncUi();
      strip.element.focus({ preventScroll: true });
      requestDraw();
      return;
    }

    const ids = checkedGroups.size ? checkedGroups : new Set(selectedId === null ? [] : [selectedId]);
    if (!ids.size) return;
    e.preventDefault();
    for (let index = placed.length - 1; index >= 0; index--) {
      if (ids.has(placed[index].id)) placed.splice(index, 1);
    }
    if (selectedId !== null && ids.has(selectedId)) {
      selectedId = null;
      selectedKeyId = null;
      previewFrameId = null;
    }
    checkedGroups.clear();
    syncUi();
    requestDraw();
  };
  window.addEventListener("keydown", onKeyDown);

  const resizeObserver = new ResizeObserver(requestDraw);
  resizeObserver.observe(viewport);

  syncUi();
  requestDraw();

  // Cleanup when the workspace is removed from the DOM.
  const observer = new MutationObserver(() => {
    if (!document.body.contains(root)) {
      recording?.stop();
      if (preview) {
        preview.destroy(); // stop the preview's rAF loop & listeners too
        preview = null;
      }
      resizeObserver.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      unsubscribeTimeline();
      timelineUI.destroy();
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return root;
}
