import "./style.css";
import { renderMainMenu } from "./menu";
import { renderWorkspace } from "./workspace";
import { loadDemo, type DemoItem } from "./demo";

const app = document.getElementById("app");

if (!app) {
  throw new Error("Missing #app container");
}

function showMenu(): void {
  app!.innerHTML = "";
  app!.append(renderMainMenu(onOpenTechnique));
}

async function onOpenTechnique(technique: string, demo?: ReadonlySet<DemoItem>): Promise<void> {
  const initial = demo ? await loadDemo(demo) : undefined;
  const workspace = renderWorkspace(technique, showMenu, initial);
  app!.innerHTML = "";
  app!.append(workspace);
}

showMenu();
