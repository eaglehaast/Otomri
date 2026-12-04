import "./style.css";
import { renderMainMenu } from "./menu";
import { renderWorkspace } from "./workspace";

const app = document.getElementById("app");

if (!app) {
  throw new Error("Missing #app container");
}

function showMenu(): void {
  app!.innerHTML = "";
  app!.append(renderMainMenu(onOpenTechnique));
}

function onOpenTechnique(technique: string): void {
  app!.innerHTML = "";
  app!.append(renderWorkspace(technique, showMenu));
}

showMenu();
