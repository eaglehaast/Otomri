import { Scene } from "./scene";
import { Camera } from "./camera";
import { renderScene } from "./renderer";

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
  backButton.textContent = "← Main Menu";
  backButton.addEventListener("click", onBackToMenu);

  const title = document.createElement("h2");
  title.className = "workspace-title";
  title.textContent = technique;

  header.append(backButton, title);

  const viewport = document.createElement("main");
  viewport.className = "canvas";

  const canvas = document.createElement("canvas");
  canvas.className = "stage-canvas";
  viewport.append(canvas);

  root.append(header, viewport);

  const scene = new Scene(3840, 3840, 1080, 1920);
  const camera = new Camera();
  const ctx = canvas.getContext("2d");

  let raf = 0;
  let dragging = false;
  let lastPointer: { x: number; y: number } | null = null;

  const requestDraw = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  };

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
    renderScene(ctx, scene, camera, w, h);
  };

  const pointerScenePos = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return camera.screenToScene({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!ctx) return;
    const p = pointerScenePos(e);
    if (scene.isInsideFrame(p)) {
      dragging = true;
      lastPointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add("frame-dragging");
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!ctx) return;
    if (dragging && lastPointer) {
      const scale = camera.getScale();
      scene.moveFrameBy(
        (e.clientX - lastPointer.x) / scale,
        (e.clientY - lastPointer.y) / scale
      );
      lastPointer = { x: e.clientX, y: e.clientY };
      requestDraw();
    } else {
      const inside = scene.isInsideFrame(pointerScenePos(e));
      canvas.classList.toggle("frame-hover", inside);
    }
  });

  const endDrag = (e: PointerEvent) => {
    dragging = false;
    lastPointer = null;
    canvas.classList.remove("frame-dragging");
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  const resizeObserver = new ResizeObserver(requestDraw);
  resizeObserver.observe(viewport);

  requestDraw();

  // Cleanup when the workspace is removed from the DOM.
  const observer = new MutationObserver(() => {
    if (!document.body.contains(root)) {
      resizeObserver.disconnect();
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  return root;
}
