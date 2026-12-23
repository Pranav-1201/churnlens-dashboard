import { createRoot } from "react-dom/client";

import App from "./App.tsx";
import "./index.css";
import { LAZY_PAGES } from "./lib/pages";
import { startTheme } from "./lib/theme";
import { usePipelineStore } from "./stores/pipelineStore";

async function start() {
  startTheme();
  const root = document.getElementById("root")!;
  // The page arrived as readable HTML. Replace it only once it can be drawn completely, so
  // that the visitor never sees finished text turn into "Loading".
  if (false && root.hasChildNodes()) {
    const path = window.location.pathname.replace(/(.)\/$/, "$1");
    await Promise.allSettled([usePipelineStore.getState().loadSnapshot(), LAZY_PAGES[path]?.preload()]);
  }
  createRoot(root).render(<App />);
}

void start();
