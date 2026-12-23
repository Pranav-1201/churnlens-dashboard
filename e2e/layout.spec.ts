import { expect, test } from "@playwright/test";

// Roadmap F12 (finding N11). At 375 px the dashboard used to be 581 px wide, so a phone
// visitor had to scroll sideways to read a sentence. Nothing may be wider than the screen.
// Each page is also saved as a picture, which CI keeps, so a layout can be looked at.

const ROUTES = ["/", "/decide", "/customer", "/evidence", "/method", "/about"];
const WIDTHS = [320, 375, 768, 1024, 1440];

for (const route of ROUTES) {
  for (const width of WIDTHS) {
    test(`${route} fits a ${width} px screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await expect(page.locator("html")).toHaveAttribute("data-results", /snapshot|run/);
      await page.waitForLoadState("networkidle");
      const name = route === "/" ? "home" : route.slice(1).replace(/\//g, "-");
      await page.screenshot({ path: `test-results/pages/${name}-${width}.png`, fullPage: true });
      const { wide, past } = await page.evaluate(() => {
        const screen = document.documentElement.clientWidth;
        return {
          wide: document.documentElement.scrollWidth,
          // What reaches past the edge, to name the culprit. Tables scroll inside themselves.
          past: [...document.body.querySelectorAll("*")]
            .filter((e) => e.getBoundingClientRect().right > screen + 1 && !e.parentElement?.closest("[role=region]"))
            .map((e) => `${e.tagName}#${e.id}.${e.getAttribute("class")} "${e.textContent?.slice(0, 40)}" ends at ${Math.round(e.getBoundingClientRect().right)} px`)
            .slice(0, 12),
        };
      });
      expect(wide, `past the edge:\n${past.join("\n")}`).toBeLessThanOrEqual(width);
    });
  }
}
