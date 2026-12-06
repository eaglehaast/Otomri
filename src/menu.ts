import { localize, createLanguageSwitcher } from "./language";
import { demoItems, type DemoItem } from "./demo";
export type TechniqueId = "cutout-animation";

export interface Technique {
  id: TechniqueId;
  label: string;
}

export const techniques: Technique[] = [
  { id: "cutout-animation", label: "Cutout Animation" },
];

export function renderMainMenu(
  onOpenTechnique: (technique: string, demo?: ReadonlySet<DemoItem>) => Promise<void>
): HTMLElement {
  const root = document.createElement("div");
  root.className = "screen menu";

  const title = document.createElement("h1");
  title.className = "brand";
  title.textContent = "Otomri";

  const heading = document.createElement("h2");
  heading.className = "heading";
  localize(heading, "textContent", "Animation techniques");

  const list = document.createElement("div");
  list.className = "techniques";
  const status = document.createElement("p");
  status.className = "demo-status";
  status.setAttribute("role", "status");
  let loading = false;
  const open = async (label: string, items?: ReadonlySet<DemoItem>) => {
    if (loading) return;
    loading = true;
    status.hidden = !items;
    localize(status, "textContent", "Loading example");
    try {
      await onOpenTechnique(label, items);
    } catch {
      status.hidden = false;
      localize(status, "textContent", "Could not open example");
    } finally {
      loading = false;
    }
  };

  for (const technique of techniques) {
    const button = document.createElement("button");
    button.className = "technique-button";
    button.type = "button";
    localize(button, "textContent", technique.label);
    button.addEventListener("click", () => { void open(technique.label); });
    list.append(button);
  }

  const demo = document.createElement("fieldset");
  demo.className = "demo-menu";
  const legend = document.createElement("legend");
  localize(legend, "textContent", "Example scene");
  demo.append(legend);
  const inputs = new Map<DemoItem, HTMLInputElement>();
  const options = document.createElement("div");
  options.className = "demo-options";
  const launch = document.createElement("button");
  launch.className = "technique-button";
  launch.type = "button";
  localize(launch, "textContent", "Open example");
  for (const { id, label } of demoItems) {
    const item = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = id === "forest" || id === "hunter" || id === "dog";
    checkbox.addEventListener("change", () => {
      launch.disabled = ![...inputs.values()].some((input) => input.checked);
    });
    const text = document.createElement("span");
    localize(text, "textContent", label);
    item.append(checkbox, text);
    options.append(item);
    inputs.set(id, checkbox);
  }
  launch.addEventListener("click", () => {
    const selected = new Set([...inputs].filter(([, input]) => input.checked).map(([id]) => id));
    if (selected.size) void open(techniques[0].label, selected);
  });
  status.hidden = true;
  demo.append(options, launch, status);
  root.append(createLanguageSwitcher(), title, heading, list, demo);
  return root;
}
