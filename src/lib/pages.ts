import { createElement, lazy, type ComponentType } from "react";

type Load = () => Promise<{ default: ComponentType }>;
export type LazyPage = ComponentType & { preload: () => Promise<void> };

/** The file of a page did not arrive. React and some browsers remember that, so only loading
 *  the site again helps, for example after a new version replaced the file. */
export class PageFileError extends Error {}

/** A page in its own file. After `preload` it draws at once, without a "Loading" moment. */
export function lazyPage(load: Load): LazyPage {
  let ready: ComponentType | null = null;
  const Later = lazy(() => load().catch((e) => { throw new PageFileError(String(e)); }));
  const LazyPage = () => createElement(ready ?? Later);
  return Object.assign(LazyPage, {
    preload: async () => {
      ready = (await load()).default;
    },
  });
}

/** The public addresses besides the start page. Each is also written as HTML at build time. */
export const LAZY_PAGES: Record<string, LazyPage> = {
  "/decide": lazyPage(() => import("../pages/Decide")),
  "/your-data": lazyPage(() => import("../pages/YourData")),
  "/customer": lazyPage(() => import("../pages/Customer")),
  "/evidence": lazyPage(() => import("../pages/Evidence")),
  "/method": lazyPage(() => import("../pages/Method")),
  "/about": lazyPage(() => import("../pages/About")),
  "/privacy": lazyPage(() => import("../pages/Privacy")),
};
