/** Roadmap F16: the colour tokens keep text and controls readable in both themes (WCAG 2.2 AA). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../index.css"), "utf8");

function tokens(selector: string): Record<string, number[]> {
  const block = css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*([\d.]+) ([\d.]+)% ([\d.]+)%/g)].map((m) => [m[1], m.slice(2, 5).map(Number)]),
  );
}

function luminance([h, s, l]: number[]): number {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function contrast(a: number[], b: number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ["foreground", "muted-foreground", "primary", "risk"];
const SURFACES = ["background", "card", "muted"];

it("measures contrast correctly", () => {
  expect(contrast([0, 0, 0], [0, 0, 100])).toBeCloseTo(21, 5);
});

describe.each([[":root"], [".dark"]])("theme %s", (selector) => {
  const t = tokens(selector);

  it.each(TEXT.flatMap((text) => SURFACES.map((s) => [text, s])))("%s text on %s is at least 4.5 to 1", (text, s) => {
    expect(contrast(t[text], t[s])).toBeGreaterThanOrEqual(4.5);
  });

  it("button text is at least 4.5 to 1", () => {
    expect(contrast(t["primary-foreground"], t.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["background", "card"])("the edge of a control on %s is at least 3 to 1", (s) => {
    expect(contrast(t.input, t[s])).toBeGreaterThanOrEqual(3);
  });
});
