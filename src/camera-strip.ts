import { localize } from "./language";

export function createCameraStrip(actions: {
  seek: (time: number) => void;
  togglePlayback: () => void;
  addKey: () => void;
  removeKey: () => void;
}) {
  const element = document.createElement("section");
  element.className = "camera-strip";
  element.hidden = true;
  const heading = document.createElement("strong");
  localize(heading, "textContent", "Camera");
  const button = (label: string, action: () => void) => {
    const control = document.createElement("button");
    control.type = "button";
    localize(control, "textContent", label);
    control.addEventListener("click", action);
    return control;
  };
  const play = button("Play", actions.togglePlayback);
  const add = button("Add Keyframe", actions.addKey);
  const remove = button("Remove keyframe", actions.removeKey);
  const time = document.createElement("output");
  const seek = document.createElement("input");
  seek.type = "range";
  seek.min = "0";
  seek.step = "any";
  localize(seek, "aria-label", "Camera time");
  seek.addEventListener("input", () => actions.seek(seek.valueAsNumber));
  const ruler = document.createElement("div");
  ruler.className = "camera-ruler";
  ruler.append(seek);
  const markers = document.createElement("div");
  markers.className = "camera-markers";
  ruler.append(markers);
  const header = document.createElement("div");
  header.className = "camera-strip-controls";
  header.append(heading, play, add, remove, time);
  const controls = document.createElement("div");
  controls.className = "camera-strip-main";
  const help = document.createElement("span");
  help.className = "camera-strip-help";
  localize(help, "textContent", "Drag the yellow frame on the scene. Set a key to save this view.");
  controls.append(header, ruler, help);
  const preview = document.createElement("div");
  preview.className = "camera-strip-preview";
  const previewLabel = document.createElement("span");
  localize(previewLabel, "textContent", "Camera view");
  const canvas = document.createElement("canvas");
  localize(canvas, "aria-label", "Camera view");
  preview.append(previewLabel, canvas);
  element.append(controls, preview);
  let markerKey = "";

  function refresh(enabled: boolean, playing: boolean, position: number, duration: number, keys: number[]) {
    element.hidden = !enabled;
    if (!enabled) return;
    seek.max = String(duration);
    seek.value = String(position);
    const readout = position.toFixed(2);
    if (time.dataset.value !== readout) {
      time.dataset.value = readout;
      localize(time, "textContent", "{0}s", readout);
    }
    play.disabled = keys.length < 2;
    if (play.dataset.playing !== String(playing)) {
      play.dataset.playing = String(playing);
      play.textContent = playing ? "❚❚" : "▶";
      localize(play, "aria-label", playing ? "Pause" : "Play");
    }
    add.disabled = playing;
    remove.disabled = playing || !keys.some((key) => Math.abs(key - position) < 0.0001);
    const nextKey = JSON.stringify([duration, keys]);
    if (nextKey !== markerKey) {
      markerKey = nextKey;
      markers.replaceChildren(...keys.map((key) => {
        const marker = document.createElement("button");
        marker.type = "button";
        marker.style.left = `${key / duration * 100}%`;
        localize(marker, "aria-label", "Keyframe at {0}s", key.toFixed(2));
        localize(marker, "title", "Keyframe at {0}s", key.toFixed(2));
        marker.addEventListener("click", () => actions.seek(key));
        return marker;
      }));
    }
  }

  return { element, canvas, refresh };
}
