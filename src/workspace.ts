import { localize, translate, createLanguageSwitcher } from "./language";
import { Scene } from "./scene";
import { Camera } from "./camera";
import { renderScene, hitTestHandle } from "./renderer";
import { CORNER_LIST, displayCornerPos, hitTestImage, displayScale, translateDisplayed } from "./render";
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
  onBackToMenu: () => void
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

  const title = document.createElement("h2");
  title.className = "workspace-title";
  localize(title, "textContent", technique);

  const addImageButton = document.createElement("button");
  addImageButton.className = "add-image-button";
  addImageButton.type = "button";
  localize(addImageButton, "textContent", "Add Image");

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

  let importRequest: { kind: "images" } | { kind: "frames"; target: PlacedImage | null } | null = null;
  fileInput.addEventListener("cancel", () => { importRequest = null; });

  fileInput.addEventListener("change", async () => {
    const files = Array.from(fileInput.files ?? []);
    const request = importRequest;
    importRequest = null;
    fileInput.value = "";
    if (!request || files.length === 0) return;

    const images = await loadFiles(files);
    if (!images?.length) return;

    if (request.kind === "frames") {
      if (request.target && !placed.includes(request.target)) return;
      const target = request.target ?? images[0];
      const addedFrames = (request.target ? images : images.slice(1))
        .map((image) => makeFrame(image.source));
      target.anim.frames.push(...addedFrames);
      if (!request.target) {
        const startCount = placed.length;
        placed.push(target);
        placeNewImages(placed, scene, startCount);
        selectedId = target.id;
        expandedFramesId = target.id;
      }
      if (mode === "scene" && selectedId === target.id) {
        stopGroupPlayback();
        previewFrameId = request.target ? addedFrames[0].id : target.anim.frames[0].id;
      }
      syncUi();
      requestDraw();
      return;
    }

    const startCount = placed.length;
    placed.push(...images);
    placeNewImages(placed, scene, startCount);
    if (images.length > 0) {
      selectedId = images[images.length - 1].id;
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

  // Mode switcher: Scene (image editing) / Camera (frame positioning).
  const modeGroup = document.createElement("div");
  modeGroup.className = "mode-switch";
  modeGroup.setAttribute("role", "group");
  localize(modeGroup, "aria-label", "Workspace mode");

  const sceneModeButton = document.createElement("button");
  sceneModeButton.type = "button";
  sceneModeButton.className = "mode-button";
  localize(sceneModeButton, "textContent", "Scene");

  const cameraModeButton = document.createElement("button");
  cameraModeButton.type = "button";
  cameraModeButton.className = "mode-button";
  localize(cameraModeButton, "textContent", "Camera");

  const animationModeButton = document.createElement("button");
  animationModeButton.type = "button";
  animationModeButton.className = "mode-button";
  localize(animationModeButton, "textContent", "Animation");

  modeGroup.append(sceneModeButton, cameraModeButton, animationModeButton);

  header.append(
    backButton,
    title,
    modeGroup,
    addImageButton,
    duplicateButton,
    saveProjectButton,
    loadProjectButton,
    previewButton,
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
  let scene = new Scene(3840, 3840, 1080, 1920);
  const camera = new Camera();
  const timeline = new Timeline(); // shared playback clock (camera/objects/effects)
  const groupTimeline = new Timeline();
  const checkedGroups = new Set<number>();
  const playbackGroups = new Set<number>();
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  const placed: PlacedImage[] = [];
  let selectedId: number | null = null;
  let editingObjectId: number | null = null;
  let expandedFramesId: number | null = null;
  let previewFrameId: number | null = null;
  let mode: Mode = "scene"; // Scene is active by default
  // Active clean frame preview overlay (see the Preview button handling below).
  let preview: PreviewHandle | null = null;

  const setMode = (next: Mode) => {
    if (preview) return; // the preview is read-only: no mode switch while open
    if (mode === next) return;
    editingObjectId = null;
    stopGroupPlayback();
    mode = next;
    // Objects, their parameters, layer order and frame position are untouched:
    // all modes operate on the same shared scene state.
    syncUi();
    requestDraw();
  };

  sceneModeButton.addEventListener("click", () => setMode("scene"));
  cameraModeButton.addEventListener("click", () => setMode("camera"));
  animationModeButton.addEventListener("click", () => setMode("animation"));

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
    groupTimeline.stop();
    playbackGroups.clear();
  };

  const playGroups = (id: number) => {
    if (mode !== "scene" || preview || groupTimeline.playing) return;
    const groups = placed.filter((img) => img.anim.frames.length > 1 &&
      (checkedGroups.size > 1 ? checkedGroups.has(img.id) : img.id === id));
    if (!groups.length) return;
    if (groups.length !== playbackGroups.size || groups.some((img) => !playbackGroups.has(img.id))) {
      stopGroupPlayback();
      for (const img of groups) playbackGroups.add(img.id);
    }
    groupTimeline.setDuration(groups.some((img) => img.anim.loop)
      ? Infinity : Math.max(...groups.map((img) => sequenceDurationMs(img.anim))) / 1000);
    groupTimeline.play();
    syncUi();
    requestDraw();
  };

  const displayedFrame = (img: PlacedImage) =>
    playbackGroups.has(img.id) ? frameAtTime(img.anim, groupTimeline.currentTime) :
      img.id === selectedId ? scenePreviewFrame() : undefined;

  const selectPreviewFrame = (id: number) => {
    stopGroupPlayback();
    previewFrameId = id;
    syncUi();
    requestDraw();
  };

  const reorderFrames = (from: number, to: number) => {
    const img = selectedImage();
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

  const displayImages = () => mode === "scene" ? placed.map(displayImage) : placed;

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
    onAddLayer: () => addImageButton.click(),
    onPlay: playGroups,
    onPause: () => {
      groupTimeline.pause();
      syncUi();
      requestDraw();
    },
    onTogglePlaybackGroup: (id, checked) => {
      if (checked) checkedGroups.add(id);
      else checkedGroups.delete(id);
      stopGroupPlayback();
      syncUi();
      requestDraw();
    },
    onToggleFrames: (id) => {
      expandedFramesId = expandedFramesId === id ? null : id;
      if (expandedFramesId === null && editingObjectId === id) {
        editingObjectId = null;
        offsetToggle.checked = false;
      }
      selectedId = id;
      syncUi();
      requestDraw();
    },
    onSelect: (id) => {
      selectedId = id;
      syncUi();
      requestDraw();
    },
    onReorder: (from, to) => {
      const [img] = placed.splice(from, 1);
      if (img) placed.splice(to, 0, img);
      syncUi();
      requestDraw();
    },
  });

  // Frames panel: sequence editor for the object selected in Layers.
  const framesPanel = createFramesPanel({
    onPreviewFrame: selectPreviewFrame,
    onAddFrame: () => {
      importRequest = { kind: "frames", target: selectedImage() };
      fileInput.click(); // reuse the existing import mechanism
    },
    onSetDuration: (frameIndex, ms) => {
      const img = selectedImage();
      const frame = img?.anim.frames[frameIndex];
      if (!frame) return;
      if (img && playbackGroups.has(img.id)) stopGroupPlayback();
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
      if (playbackGroups.has(img.id)) stopGroupPlayback();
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
    if (!img || img.id !== expandedFramesId) return;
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
  const offsetText = document.createElement("span");
  localize(offsetText, "textContent", "Move only this frame");
  offsetLabel.append(offsetToggle, offsetText);
  objectTools.append(offsetLabel);
  framesPanel.element.prepend(groupNameLabel, objectTools);

  sidePanels.append(layersPanel.element, framesPanel.element);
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
    if (groupTimeline.playing) groupTimeline.pause();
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
    const animating = mode === "animation";
    const editable = mode === "scene";
    duplicateButton.disabled = !editable || selectedImage() === null;
    addImageButton.disabled = !editable;
    sceneModeButton.classList.toggle("active", mode === "scene");
    cameraModeButton.classList.toggle("active", mode === "camera");
    animationModeButton.classList.toggle("active", mode === "animation");
    timelineUI.element.style.display = animating ? "" : "none";
    const editingFrames = editable && selectedId !== null && selectedId === expandedFramesId;
    if (editingObjectId !== selectedId) {
      editingObjectId = null;
      offsetToggle.checked = false;
    }
    const editingObject = isEditingObject();
    objectTools.hidden = !editingObject;
    if (editingObject) {
      const img = selectedImage();
      if (img) {
        rotationInput.value = String(img.rotation);
        opacityInput.value = String(img.opacity);
        offsetLabel.hidden = img.anim.frames.length < 2;
      }
    }
    framesPanel.element.style.display = animating || editingFrames || (editable && selectedId === null) ? "" : "none";
    framesPanel.element.classList.toggle("scene-frames", editable);
    groupNameLabel.hidden = !editingFrames;
    if (editingFrames && document.activeElement !== groupName) {
      const img = selectedImage();
      groupName.value = img?.name || img?.source.name || "";
    }
    if ([...playbackGroups].some((id) =>
      !placed.some((img) => img.id === id && img.anim.frames.length > 1))) stopGroupPlayback();
    layersPanel.refresh(placed, mode === "camera" ? null : selectedId,
      editingFrames ? selectedId : null, editable, checkedGroups,
      groupTimeline.playing ? playbackGroups : null);
    framesPanel.refresh(placed, animating || editingFrames ? selectedId : null,
      editingFrames ? scenePreviewFrame()?.id : undefined);
    frameStrip.refresh(editingFrames ? selectedImage() : null, scenePreviewFrame()?.id);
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
  const frameStrip = createFrameStrip({
    onPreview: selectPreviewFrame,
    onReorder: reorderFrames,
    onResize: (durations) => {
      const img = selectedImage();
      if (mode !== "scene" || !img || img.id !== expandedFramesId) return;
      if (playbackGroups.has(img.id)) stopGroupPlayback();
      for (const frame of img.anim.frames) {
        const duration = durations.get(frame.id);
        if (duration !== undefined) frame.durationMs = duration;
      }
      syncUi();
      requestDraw();
    },
  });
  canvasColumn.append(frameStrip.element, timelineUI.element);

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
      placed.length = 0;
      placed.push(...loaded.images);
      timeline.setDuration(loaded.duration);
      timeline.seek(0);
      selectedId = null;
      editingObjectId = null;
      expandedFramesId = null;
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
  type DragMode = "none" | "frame" | "image" | "resize" | "key";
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
    const wasPlaying = groupTimeline.playing;
    groupTimeline.tick(now);
    if (wasPlaying && !groupTimeline.playing) syncUi();
    draw();
    if (timeline.playing || groupTimeline.playing) {
      raf = requestAnimationFrame(drawFrame);
    }
  };

  const unsubscribeTimeline = timeline.subscribe(() => {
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

    const animating = mode === "animation"; // keyframes apply only while animating
    const movingImage = dragMode === "image";
    const selId = !movingImage && (animating || isEditingObject()) ? selectedId : null;
    renderScene(
      ctx,
      scene,
      camera,
      w,
      h,
      displayImages(),
      selId,
      mode !== "scene", // frame + dimming are hidden in Scene mode
      timeline.currentTime, // shared clock drives per-object frame selection
      animating // positional keyframes apply only while animating
    );

    const frameImage = isEditingObject() && !preview && !movingImage ? selectedImage() : null;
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
    const img = animating ? selectedImage() : null;
    const key = animating ? selectedKey() : null;
    const scale = camera.getScale();
    for (const el of Array.from(keyOverlay.children)) {
      if (el !== keyHandle) el.remove();
    }
    if (img && key && !movingImage) {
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

  const basePointerPosition = (event: PointerEvent) => {
    const point = pointerScenePos(event);
    const frame = draggedImage && mode === "scene" ? displayedFrame(draggedImage) : undefined;
    return { x: point.x - (frame?.offsetX ?? 0), y: point.y - (frame?.offsetY ?? 0) };
  };

  // Distance in screen px from a point to the frame border.
  const distanceToFrameBorder = (screen: { x: number; y: number }): number => {
    const r = scene.frameRect();
    const tl = camera.sceneToScreen({ x: r.x, y: r.y });
    const fw = r.w * camera.getScale();
    const fh = r.h * camera.getScale();
    const dx = Math.max(tl.x - screen.x, 0, screen.x - (tl.x + fw));
    const dy = Math.max(tl.y - screen.y, 0, screen.y - (tl.y + fh));
    return Math.hypot(dx, dy);
  };

  addImageButton.addEventListener("click", () => {
    importRequest = { kind: "images" };
    fileInput.click();
  });

  const openObjectTools = (img: PlacedImage) => {
    if (mode !== "scene" || preview) return;
    const frame = displayedFrame(img);
    stopGroupPlayback();
    selectedId = expandedFramesId = editingObjectId = img.id;
    previewFrameId = frame?.id ?? null;
    offsetToggle.checked = false;
    syncUi();
    requestDraw();
  };

  canvas.addEventListener("dblclick", (event) => {
    if (mode !== "scene" || preview) return;
    const hit = hitTestImage(displayImages(), pointerScenePos(event), timeline.currentTime, false);
    if (hit) openObjectTools(hit);
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (!ctx || preview || e.button !== 0) return;
    const p = pointerScenePos(e);
    const screen = pointerScreenPos(e);

    if (mode === "camera") {
      // Camera mode: only the frame moves; images are not selectable.
      if (distanceToFrameBorder(screen) <= FRAME_EDGE_HIT) {
        dragMode = "frame";
        lastPointer = { x: e.clientX, y: e.clientY };
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add("frame-dragging");
        requestDraw();
      }
      return;
    }

    const sel = selectedImage();

    // In Animation mode interaction follows the displayed (interpolated)
    // geometry; in Scene mode there is no animation applied (animate=false).
    const animate = mode === "animation";
    const key = animate ? selectedKey() : null;

    // Priority: corner handles of the selection -> image body.
    const displayed = sel ? displayImage(sel) : null;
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
              stopGroupPlayback();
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
      if (dragMode === "frame") {
        scene.moveFrameBy(dx, dy);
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
      if (mode !== "scene") {
        // Camera / Animation modes: only the frame border reacts to the pointer.
        const nearBorder = distanceToFrameBorder(screen) <= FRAME_EDGE_HIT;
        canvas.classList.remove("resize-hover", "image-hover");
        canvas.classList.toggle("frame-hover", nearBorder);
        return;
      }
      const sel = selectedImage();
      // Only Scene mode reaches this branch; animation is never applied here.
      const overHandle = sel && isEditingObject()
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
    lastPointer = null;
    canvas.classList.remove("frame-dragging", "image-dragging");
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    if (movedFrame) syncUi();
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

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && isEditingObject() && !preview) {
      editingObjectId = null;
      offsetToggle.checked = false;
      syncUi();
      requestDraw();
      return;
    }
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    if (mode !== "scene" || preview || e.defaultPrevented || e.repeat ||
      e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target;
    if (target instanceof HTMLElement && (target.isContentEditable ||
      target.matches("input:not([type=checkbox]), textarea, select"))) return;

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
    if (expandedFramesId !== null && ids.has(expandedFramesId)) expandedFramesId = null;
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
