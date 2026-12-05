import { localize, createLanguageSwitcher } from "./language";
export type TechniqueId = "cutout-animation";

export interface Technique {
  id: TechniqueId;
  label: string;
}

export const techniques: Technique[] = [
  { id: "cutout-animation", label: "Cutout Animation" },
];

export function renderMainMenu(
  onOpenTechnique: (technique: string) => void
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

  for (const technique of techniques) {
    const button = document.createElement("button");
    button.className = "technique-button";
    button.type = "button";
    localize(button, "textContent", technique.label);
    button.addEventListener("click", () => onOpenTechnique(technique.label));
    list.append(button);
  }

  root.append(createLanguageSwitcher(), title, heading, list);
  return root;
}
