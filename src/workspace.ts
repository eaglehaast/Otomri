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

  const canvas = document.createElement("main");
  canvas.className = "canvas";

  root.append(header, canvas);
  return root;
}
