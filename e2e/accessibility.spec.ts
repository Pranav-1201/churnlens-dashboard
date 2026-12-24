import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Roadmap Phase 5: an automated accessibility check with zero serious violations. It finds only
// what a program can see; the keyboard and small-screen tests are in production.spec.ts.

const PAGES = ["/", "/decide", "/customer", "/evidence", "/method", "/about", "/privacy", "/nowhere"];

/** The serious and critical findings of axe, one line for each element. */
async function serious(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const lines = (impacts: string[]) =>
    violations
      .filter((v) => impacts.includes(v.impact ?? ""))
      .flatMap((v) => v.nodes.map((n) => `${v.impact} ${v.id}: ${n.target.join(" ")} (${n.failureSummary?.replace(/\s+/g, " ")})`));
  for (const line of lines(["moderate", "minor"])) console.log(`${page.url()} ${line}`);
  return lines(["serious", "critical"]);
}

async function open(page: Page, address: string) {
  await page.goto(address);
  await expect(page.locator("html")).toHaveAttribute("data-results", "snapshot");
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in the ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const path of PAGES) {
      test(`${path} has no serious accessibility problem`, async ({ page }) => {
        for (const width of [375, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await open(page, path);
          expect(await serious(page), `at ${width} px`).toEqual([]);
        }
      });
    }

    test("a scored customer and an open menu have none either", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 900 });
      await open(page, "/customer");
      await page.getByRole("button", { name: "Score this customer" }).click();
      await expect(page.getByRole("heading", { name: "What moved the score" })).toBeVisible();
      expect(await serious(page), "after scoring").toEqual([]);
      await page.getByLabel("Months as a customer").fill("-1");
      expect(await serious(page), "with an invalid entry").toEqual([]);
      await page.getByRole("button", { name: "Menu" }).click();
      expect(await serious(page), "with the menu open").toEqual([]);
    });
  });
}

test("the check notices a problem", async ({ page }) => {
  await open(page, "/about");
  await page.evaluate(() => {
    document.querySelector("main")!.append(document.createElement("button"));
    document.querySelector<HTMLElement>("main p")!.style.color = getComputedStyle(document.body).backgroundColor;
  });
  const found = (await serious(page)).join("\n");
  expect(found).toContain("button-name");
  expect(found).toContain("color-contrast");
});
