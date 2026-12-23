/**
 * Roadmap Q16 / Q17. A guard on the source itself: the interface must never invent a number.
 *
 * The September audit found fabricated charts, the November audit found four more that the
 * first fix list had missed, because nothing stopped the next one. This test is that stop:
 * it fails the build when a page draws data from a random generator, a formula, or a
 * procedural sequence, and when a currency symbol that the dataset does not use creeps back.
 *
 * It reads source as text on purpose. It is a tripwire for the known ways a chart gets
 * made up, not a proof that no literal number exists anywhere (see docs/CONSTRAINTS.md rule 3).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");

/** Tests are not part of "what a visitor reads as data". */
const SKIP = [join(SRC, "test")];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (SKIP.some((s) => full === s || full.startsWith(s + "\\") || full.startsWith(s + "/"))) return [];
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

/** Strip comments so a sentence that merely mentions a banned call does not trip the guard. */
function code(file: string): string {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function offenders(pattern: RegExp): string[] {
  return sourceFiles(SRC)
    .filter((f) => pattern.test(code(f)))
    .map((f) => relative(SRC, f).replace(/\\/g, "/"));
}

describe("source guard: no invented data", () => {
  it("scans every page and the code behind it (scanning nothing would prove nothing)", () => {
    const scanned = sourceFiles(SRC).map((f) => relative(SRC, f).replace(/\\/g, "/"));
    for (const page of ["Home", "Decide", "Customer", "Evidence", "Method", "About"]) {
      expect(scanned).toContain(`pages/${page}.tsx`);
    }
    expect(scanned).toEqual(expect.arrayContaining([
      "components/RiskStrip.tsx", "components/ProfitChart.tsx", "hooks/useScenario.ts",
      "lib/scenario.ts", "lib/decision.ts", "services/score.ts", "stores/pipelineStore.ts",
    ]));
  });

  it("no page, hook, service or store uses Math.random", () => {
    expect(offenders(/Math\.random\s*\(/)).toEqual([]);
  });

  it("no chart is drawn from a power or exponent formula", () => {
    expect(offenders(/Math\.pow\s*\(/)).toEqual([]);
  });

  it("no data series is generated with Array.from({ length }, mapper)", () => {
    // The mapper argument is what makes it a generator. A bare Array.from({ length: 4 })
    // used to render loading skeletons is not data and is deliberately not matched.
    expect(offenders(/Array\.from\(\s*\{\s*length\s*:[^}]*\}\s*,/)).toEqual([]);
  });

  it("no claim the code does not support (roadmap Q15)", () => {
    // The costs rest on assumptions, and every candidate is scored on the test set.
    expect(offenders(/not guessed|evaluated (exactly )?once/i)).toEqual([]);
  });

  it("no rupee sign:the dataset is in US dollars (roadmap Q17, DEC-014)", () => {
    expect(offenders(/₹/)).toEqual([]);
  });
});
