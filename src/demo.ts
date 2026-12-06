import { makeFrame } from "./frames";
import { centerPivot, importImages, type PlacedImage } from "./images";
import { Scene } from "./scene";
import { translate } from "./language";

export const demoItems = [
  { id: "forest", label: "Forest" },
  { id: "hunter", label: "Hunter" },
  { id: "dog", label: "Dog" },
  { id: "rain", label: "Rain" },
  { id: "splashes", label: "Rain splashes" },
  { id: "wind", label: "Wind gusts" },
  { id: "leaves", label: "Flying leaves" },
  { id: "birds", label: "Birds in flight" },
] as const;

export type DemoItem = typeof demoItems[number]["id"];

function overlay(name: string, count: number, duration: number) {
  return {
    files: Array.from({ length: count }, (_, index) => `${name}_${String(index + 1).padStart(2, "0")}.png`),
    durations: Array<number>(count).fill(duration),
    height: 1, left: 0, bottom: 1,
  };
}

const specs = {
  forest: { files: ["forest.png"], durations: [1000], height: 1, left: 0, bottom: 1 },
  hunter: {
    files: ["hunter_01.png", "hunter_02.png", "hunter_03.png", "hunter_04.png", "hunter_05.png"],
    durations: [1000, 180, 180, 180, 450], height: 0.43, left: 0.23, bottom: 0.87,
  },
  dog: {
    files: ["dog_01.png", "dog_02.png", "dog_03.png", "dog_04.png"],
    durations: [600, 150, 260, 240], height: 0.26, left: 0.38, bottom: 0.87,
  },
  rain: overlay("rain", 12, 65),
  splashes: overlay("splashes", 8, 80),
  wind: overlay("wind", 12, 100),
  leaves: overlay("leaves", 12, 105),
  birds: overlay("birds", 25, 115),
};

async function loadFiles(names: string[]) {
  const files = await Promise.all(names.map(async (name) => {
    const response = await fetch(`${import.meta.env.BASE_URL}examples/${name}`);
    if (!response.ok) throw new Error(`Could not load ${name}`);
    return new File([await response.blob()], name, { type: "image/png" });
  }));
  return importImages(files);
}

export async function loadDemo(selected: ReadonlySet<DemoItem>) {
  const width = 3840;
  const height = 1740;
  const scene = new Scene(width, height, width, height);
  const images: PlacedImage[] = await Promise.all(demoItems.filter(({ id }) => selected.has(id)).map(async ({ id, label }) => {
    const spec = specs[id];
    const [image, ...additional] = await loadFiles(spec.files);
    if (!image) throw new Error(`No image loaded for ${id}`);
    image.name = translate(label);
    image.background = id === "forest" || undefined;
    image.height = height * spec.height;
    image.width = id === "forest" ? width : image.height * image.source.naturalWidth / image.source.naturalHeight;
    image.pos = { x: width * spec.left, y: height * spec.bottom - image.height };
    image.pivot = centerPivot(image.pos, image.width, image.height);
    image.anim.frames[0].durationMs = spec.durations[0];
    image.anim.frames.push(...additional.map((frame, index) => makeFrame(frame.source, spec.durations[index + 1])));
    return image;
  }));
  return { scene, images };
}
