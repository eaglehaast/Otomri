import { Camera } from "./camera";
import type { PlacedImage } from "./images";
import { renderScene } from "./renderer";
import type { Scene } from "./scene";

const FPS = 30;
const MAX_SIDE = 1080;
const CHROME = { grid: false, frameOverlay: false, sceneOutline: false, selection: false };

export function recordScene(
  scene: Scene,
  onComplete: (video: Blob) => void,
  onError: () => void,
) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, MAX_SIDE / Math.max(scene.width, scene.height));
  canvas.width = Math.max(2, Math.round(scene.width * scale / 2) * 2);
  canvas.height = Math.max(2, Math.round(scene.height * scale / 2) * 2);
  const ctx = canvas.getContext("2d");
  if (!ctx || !canvas.captureStream || typeof MediaRecorder === "undefined") throw new Error("Recording unavailable");
  const stream = canvas.captureStream(FPS);
  const camera = new Camera();
  const chunks: Blob[] = [];
  let failed = false;
  const release = () => stream.getTracks().forEach((track) => track.stop());
  let recorder: MediaRecorder;
  try {
    const mimeType = ["video/mp4", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error("No supported video format");
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
    recorder.addEventListener("dataavailable", (event) => {
      if (event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener("error", () => {
      failed = true;
      release();
      onError();
    });
    recorder.addEventListener("stop", () => {
      release();
      if (failed) return;
      if (chunks.length) onComplete(new Blob(chunks, { type: recorder.mimeType || mimeType }));
      else onError();
    });
    recorder.start(1000);
  } catch (error) {
    release();
    throw error;
  }
  let lastFrame = -Infinity;
  return {
    draw(currentScene: Scene, images: PlacedImage[], time: number, animate: boolean, now: number) {
      if (recorder.state !== "recording" || now - lastFrame < 1000 / FPS - 2) return;
      lastFrame = now;
      camera.fit(currentScene, canvas.width, canvas.height);
      renderScene(ctx, currentScene, camera, canvas.width, canvas.height, images, null, false, time, animate, CHROME);
    },
    stop() {
      if (recorder.state !== "inactive") recorder.stop();
    },
  };
}

export function downloadVideo(video: Blob) {
  const url = URL.createObjectURL(video);
  const link = document.createElement("a");
  link.href = url;
  link.download = `otomri-${Date.now()}.${video.type.startsWith("video/mp4") ? "mp4" : "webm"}`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
