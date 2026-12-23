/** Used at build time only, by scripts/prerender.mjs: turns each public page into HTML. */
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";

import { AppRoutes } from "./App";
import { LAZY_PAGES } from "./lib/pages";

export const PUBLIC_PATHS = ["/", ...Object.keys(LAZY_PAGES)];

export async function render(path: string): Promise<string> {
  await LAZY_PAGES[path]?.preload();
  return renderToString(<StaticRouter location={path}><AppRoutes /></StaticRouter>);
}
