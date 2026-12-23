import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";

import type { PipelineResults } from "@/services/api";

/** A fresh copy of the committed results, the file every visitor gets. */
export const loadResults = (): PipelineResults =>
  JSON.parse(readFileSync(join(__dirname, "../../models/results_snapshot.json"), "utf8"));

/** jsdom has no layout, which the charts and the page arrival need. */
export function stubLayout() {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("scrollTo", vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
}
