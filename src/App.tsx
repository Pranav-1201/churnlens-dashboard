import { lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import Shell from "./layouts/Shell";
import { OLD_ROUTES } from "./lib/links";
import { READ_ONLY } from "./lib/runtime";
import Home from "./pages/Home";
import { usePipelineStore } from "./stores/pipelineStore";

const Decide = lazy(() => import("./pages/Decide"));
const Customer = lazy(() => import("./pages/Customer"));
const Evidence = lazy(() => import("./pages/Evidence"));
const Method = lazy(() => import("./pages/Method"));
const About = lazy(() => import("./pages/About"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Run = READ_ONLY ? null : lazy(() => import("./pages/Run"));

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
        <Route path="/decide" element={<Decide />} />
        <Route path="/customer" element={<Customer />} />
        <Route path="/evidence" element={<Evidence />} />
        <Route path="/method" element={<Method />} />
        <Route path="/about" element={<About />} />
        {Run && <Route path="/run" element={<Run />} />}
        {Object.entries(OLD_ROUTES).map(([from, to]) => <Route key={from} path={from} element={<Moved to={to} />} />)}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  // The committed results load once, so every address shows data without a pipeline run.
  useEffect(() => void usePipelineStore.getState().loadSnapshot(), []);
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
