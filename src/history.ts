import type { PlacedImage } from "./images";
import { Scene } from "./scene";

export function copyImageState(image: PlacedImage): PlacedImage {
  const { source, anim, ...state } = image;
  return {
    ...structuredClone(state),
    source,
    anim: { ...anim, frames: anim.frames.map((frame) => ({ ...frame })) },
  };
}

export function copySceneState(scene: Scene): Scene {
  return Object.assign(new Scene(), structuredClone(scene));
}

export function createHistory<State>(limit = 50) {
  const past: { key: string; state: State }[] = [];
  const future: typeof past = [];
  let current: (typeof past)[number] | undefined;

  return {
    record(key: string, snapshot: () => State) {
      if (current?.key === key) return;
      if (current) past.push(current);
      if (past.length > limit) past.shift();
      current = { key, state: snapshot() };
      future.length = 0;
    },
    step(redo: boolean): State | undefined {
      const source = redo ? future : past;
      const destination = redo ? past : future;
      const next = source.pop();
      if (!next || !current) return;
      destination.push(current);
      current = next;
      return next.state;
    },
  };
}
