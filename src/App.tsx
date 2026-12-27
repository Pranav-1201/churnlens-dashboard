import { useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import Shell from "./layouts/Shell";
import { OLD_ROUTES } from "./lib/links";
import { LAZY_PAGES, lazyPage } from "./lib/pages";
import { READ_ONLY } from "./lib/runtime";
import Home from "./pages/Home";
import { usePipelineStore } from "./stores/pipelineStore";

const NotFound = lazyPage(() => import("./pages/NotFound"));
// Moves to LAZY_PAGES, and into the menu, when its result page is finished (docs/STAGE2_PLAN.md, PR 3).
const YourData = lazyPage(() => import("./pages/YourData"));
const Run = READ_ONLY ? null : lazyPage(() => import("./pages/Run"));

/** An old address keeps its inputs on the way to the page that replaced it. */
function Moved({ to }: { to: string }) {
  const [pathname, hash] = to.split("#");
  return <Navigate replace to={{ pathname, search: useLocation().search, hash: hash && `#${hash}` }} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Home />} />
        {Object.entries(LAZY_PAGES).map(([path, LazyPage]) => <Route key={path} path={path} element={<LazyPage />} />)}
        <Route path="/your-data" element={<YourData />} />
        {Run && <Route path="/run" element={<Run />} />}
        {Object.entries(OLD_ROUTES).map(([from, to]) => <Route key={from} path={from} element={<Moved to={to} />} />)}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  // The committed results load once, so every address shows data without a pipeline run.
  useEffect(() => {
    const { results, loadSnapshot } = usePipelineStore.getState();
    if (!results) void loadSnapshot();
  }, []);
  // public/start.js hid the HTML if it held the answer to other inputs.
  useLayoutEffect(() => void delete document.documentElement.dataset.waiting, []);
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
