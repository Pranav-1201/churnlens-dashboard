/**
 * Roadmap F14 / finding N14. One page throwing while rendering must not blank the whole
 * app: the boundary shows a recovery action, and moving to another route clears it.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { lazyPage } from "../lib/pages";
import { RouteErrorBoundary } from "./RouteErrorBoundary";

let shouldThrow = true;

function Bomb() {
  if (shouldThrow) throw new Error("render exploded");
  return <p>page content</p>;
}

beforeEach(() => {
  shouldThrow = true;
  // React logs every caught render error; keep the test output readable.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("RouteErrorBoundary", () => {
  it("renders its children when nothing throws", () => {
    shouldThrow = false;
    render(
      <RouteErrorBoundary resetKey="/a">
        <Bomb />
      </RouteErrorBoundary>,
    );
    expect(screen.getByText("page content")).toBeTruthy();
  });

  it("shows a recovery message instead of a blank screen when a child throws", () => {
    render(
      <div>
        <p>sidebar stays</p>
        <RouteErrorBoundary resetKey="/a">
          <Bomb />
        </RouteErrorBoundary>
      </div>,
    );
    expect(screen.getByText("sidebar stays")).toBeTruthy();
    expect(screen.getByText(/this page hit a problem/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
  });

  it("re-renders the children when the visitor presses Try again", () => {
    render(
      <RouteErrorBoundary resetKey="/a">
        <Bomb />
      </RouteErrorBoundary>,
    );
    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(screen.getByText("page content")).toBeTruthy();
  });

  it("loads the site again when the file of a page is gone, as after a new version", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    const Gone = lazyPage(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
    render(
      <RouteErrorBoundary resetKey="/a">
        <Suspense fallback="Loading"><Gone /></Suspense>
      </RouteErrorBoundary>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /try again/i }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("does not load the site again for a mistake while drawing", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    render(<RouteErrorBoundary resetKey="/a"><Bomb /></RouteErrorBoundary>);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(reload).not.toHaveBeenCalled();
  });

  it("clears the error when the route changes", () => {
    const { rerender } = render(
      <RouteErrorBoundary resetKey="/a">
        <Bomb />
      </RouteErrorBoundary>,
    );
    expect(screen.getByText(/this page hit a problem/i)).toBeTruthy();

    shouldThrow = false;
    rerender(
      <RouteErrorBoundary resetKey="/b">
        <Bomb />
      </RouteErrorBoundary>,
    );
    expect(screen.getByText("page content")).toBeTruthy();
  });
});
