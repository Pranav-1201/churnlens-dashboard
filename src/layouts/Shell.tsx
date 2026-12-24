import { Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { scenarioSearch } from "@/hooks/useScenario";
import { REPO_URL } from "@/lib/links";
import { READ_ONLY } from "@/lib/runtime";
import { useTheme } from "@/lib/theme";

const DESTINATIONS = [
  ["/", "Home"],
  ["/decide", "Decide"],
  ["/customer", "Customer"],
  ["/evidence", "Evidence"],
  ["/method", "Data and method"],
  ["/about", "About"],
] as const;

/** Start a new page at its top with the keyboard focus on it, or at the part the link names. */
function useArrival(main: React.RefObject<HTMLElement>) {
  const { pathname, hash } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    const arrived = first.current;
    first.current = false;
    if (!hash) {
      if (!arrived) {
        window.scrollTo(0, 0);
        main.current?.focus({ preventScroll: true });
      }
      return;
    }
    // The page may still be loading, so look for its section for a few seconds.
    let tries = 0;
    const timer = setInterval(() => {
      const target = document.getElementById(hash.slice(1));
      if (target) target.scrollIntoView();
      if (target || ++tries > 50) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [pathname, hash, main]);
}

export default function Shell() {
  const { pathname, search } = useLocation();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const kept = scenarioSearch(search);
  useArrival(main);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-20 focus:bg-card focus:p-2"
        onClick={(e) => { e.preventDefault(); main.current?.focus(); }}
      >
        Skip to the content
      </a>
      <header
        className="sticky top-0 z-10 border-b bg-background print:hidden"
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-2 sm:px-6">
          <Link to={{ pathname: "/", search: kept }} className="py-2 font-serif text-xl font-semibold">ChurnLens</Link>
          <button
            type="button"
            className="button-quiet lg:hidden"
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav id="menu" aria-label="Main" className={`${open ? "block" : "hidden"} w-full pb-3 pt-2 lg:block lg:w-auto lg:p-0`}>
            <ul className="lg:flex lg:items-center lg:gap-6">
              {DESTINATIONS.map(([to, text]) => (
                <li key={to}>
                  <NavLink
                    to={{ pathname: to, search: kept }}
                    end
                    className={({ isActive }) =>
                      `block border-b-2 py-2.5 hover:text-primary ${isActive ? "border-primary font-medium" : "border-transparent"}`}
                  >
                    {text}
                  </NavLink>
                </li>
              ))}
              <li>
                <button type="button" className="py-2.5 text-muted-foreground hover:text-primary" onClick={toggle}>
                  {dark ? "Light theme" : "Dark theme"}
                </button>
              </li>
            </ul>
          </nav>
        </div>
      </header>

      <main id="main" ref={main} tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-10 outline-none sm:px-6">
        <RouteErrorBoundary resetKey={pathname}>
          <Suspense fallback={<p role="status" className="py-14 text-muted-foreground">Loading the page</p>}>
            <Outlet />
          </Suspense>
        </RouteErrorBoundary>
      </main>

      <footer className="border-t print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <p>Worked out on IBM's public sample of telecom customers, not on live data.</p>
          <p className="flex gap-6">
            {!READ_ONLY && <Link className="link" to="/run">Run the pipeline</Link>}
            <Link className="link" to="/privacy">Privacy</Link>
            <a className="link" href={REPO_URL}>Source code</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
