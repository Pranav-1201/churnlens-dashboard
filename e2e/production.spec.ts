import { expect, test, type Page } from "@playwright/test";

import { OLD_ROUTES } from "../src/lib/links";

// Roadmap C9. A visitor to a production deployment cannot run the pipeline (the API is
// read-only), so every page must show the committed results on its own. Before this test
// existed, the demo failed and 12 of 23 routes were empty.

const PAGES = ["/", "/decide", "/customer", "/evidence", "/method", "/about", "/privacy", "/your-data"];

/** Collects uncaught page errors and console errors so a route cannot "pass" while broken. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function open(page: Page, address: string) {
  await page.goto(address);
  await expect(page.locator("html")).toHaveAttribute("data-results", "snapshot");
  await expect(page.locator("h1")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

for (const path of PAGES) {
  test(`${path} works from a cold load and after a reload`, async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, path);
    await expect(page.getByRole("main")).not.toContainText(/NaN|undefined|Loading the results/);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-results", "snapshot");
    await expect(page.locator("h1")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`${path} needs no API`, async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes(":8000")) asked.push(r.url());
    });
    await page.route("http://localhost:8000/**", (r) => r.abort());
    await open(page, path);
    expect(asked).toEqual([]);
  });
}

test("a page can send data to the scoring service and nowhere else", async ({ page }) => {
  await page.route("https://example.com/**", (r) => r.fulfill({ body: "ok", headers: { "Access-Control-Allow-Origin": "*" } }));
  await open(page, "/about");
  const reach = (url: string) => page.evaluate((u) => fetch(u).then(() => "reached", () => "refused"), url);
  expect(await reach("http://localhost:8000/livez")).toBe("reached");
  expect(await reach("https://example.com/")).toBe("refused");
});

test("the About page says how to reach the author", async ({ page }) => {
  await open(page, "/about");
  await expect(page.getByRole("main").locator('a[href^="mailto:"]')).toBeVisible();
  await expect(page.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", /^https:\/\/www\.linkedin\.com\/in\//);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("every page has its text, title and description", async ({ page }) => {
    const titles = new Set<string>();
    const descriptions = new Set<string | null>();
    for (const path of PAGES) {
      await page.goto(path);
      const heading = await page.locator("h1").textContent();
      await expect(page).toHaveTitle(`${heading} | ChurnLens`);
      await expect(page.getByRole("main")).not.toContainText(/NaN|undefined|Loading/);
      titles.add(await page.title());
      descriptions.add(await page.locator('meta[name="description"]').getAttribute("content"));
    }
    expect(titles.size).toBe(PAGES.length);
    expect(descriptions.size).toBe(PAGES.length);
    await page.goto("/");
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeVisible();
  });
});

test.describe("while the results are still on their way", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/results_snapshot-*.json", async (r) => {
      await new Promise((done) => setTimeout(done, 3000));
      await r.continue();
    });
  });

  test("the page can already be read, and never falls back to Loading", async ({ page }) => {
    await page.goto("/decide", { waitUntil: "commit" });
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeVisible({ timeout: 2500 });
    while ((await page.locator("html").getAttribute("data-results")) === null) {
      expect(await page.getByRole("main").textContent()).not.toContain("Loading");
    }
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeVisible();
  });

  test("a link with other inputs never shows the starting answer", async ({ page }) => {
    // The text can arrive before the stylesheet. Nothing is painted until then, so what counts is
    // text that is there once the browser has painted. The stylesheet is late here on purpose.
    await page.route("**/assets/*.css", async (r) => {
      await new Promise((done) => setTimeout(done, 500));
      await r.continue();
    });
    await page.goto("/decide?success=50", { waitUntil: "commit" });
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeAttached({ timeout: 2500 });
    // Asked once each time: an assertion that retries would wait until the app has taken over.
    let looks = 0;
    for (;;) {
      const now = await page.evaluate(() => ({
        taken: document.documentElement.hasAttribute("data-results"),
        painted: performance.getEntriesByType("paint").length > 0,
        shown: [...document.querySelectorAll("main p")].some((e) => e.textContent === "Contact 2,918 of 5,634 customers." && e.checkVisibility()),
      }));
      if (now.taken) break;
      if (!now.painted) continue;
      expect(now.shown).toBe(false);
      looks++;
    }
    expect(looks).toBeGreaterThan(5);
    await expect(page.getByText("Contact 3,440 of 5,634 customers.")).toBeVisible();
  });

  test("a link with other inputs THROWAWAY old wording", async ({ page }) => {
    await page.route("**/assets/*.css", async (r) => { await new Promise((done) => setTimeout(done, 500)); await r.continue(); });
    await page.goto("/decide?success=50", { waitUntil: "commit" });
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeAttached({ timeout: 2500 });
    // Asked once each time: an assertion that retries would wait until the app has taken over.
    let looks = 0;
    while ((await page.locator("html").getAttribute("data-results")) === null) {
      expect(await page.getByText("Contact 2,918 of 5,634 customers.").isVisible()).toBe(false);
      looks++;
    }
    expect(looks).toBeGreaterThan(5);
    await expect(page.getByText("Contact 3,440 of 5,634 customers.")).toBeVisible();
  });

  test("THROWAWAY new wording, real flash", async ({ page }) => {
    // The text can arrive before the stylesheet. Nothing is painted until then, so what counts is
    // text that is there once the browser has painted. The stylesheet is late here on purpose.
    await page.route("**/assets/*.css", async (r) => {
      await new Promise((done) => setTimeout(done, 500));
      const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replaceAll("[data-waiting]", "[data-nothing]") });
    });
    await page.goto("/decide?success=50", { waitUntil: "commit" });
    await expect(page.getByText("Contact 2,918 of 5,634 customers.")).toBeAttached({ timeout: 2500 });
    // Asked once each time: an assertion that retries would wait until the app has taken over.
    let looks = 0;
    for (;;) {
      const now = await page.evaluate(() => ({
        taken: document.documentElement.hasAttribute("data-results"),
        painted: performance.getEntriesByType("paint").length > 0,
        shown: [...document.querySelectorAll("main p")].some((e) => e.textContent === "Contact 2,918 of 5,634 customers." && e.checkVisibility()),
      }));
      if (now.taken) break;
      if (!now.painted) continue;
      expect(now.shown).toBe(false);
      looks++;
    }
    expect(looks).toBeGreaterThan(5);
    await expect(page.getByText("Contact 3,440 of 5,634 customers.")).toBeVisible();
  });

  test("a link with other inputs says that it is loading", async ({ page }) => {
    await page.goto("/decide?success=50", { waitUntil: "commit" });
    const note = page.getByText("Working out the answer for this link");
    await expect(note).toBeVisible({ timeout: 2500 });
    await expect(page.getByText("Contact 3,440 of 5,634 customers.")).toBeVisible();
    await expect(note).toBeHidden();
  });

  test("nothing can be typed that would be lost", async ({ page }) => {
    await page.goto("/decide", { waitUntil: "commit" });
    const rate = page.getByRole("textbox", { name: "Offers that work" });
    await expect(rate).toBeDisabled({ timeout: 2500 });
    await rate.fill("50"); // waits until the field can be used
    await expect(page.getByText("Contact 3,440 of 5,634 customers.")).toBeVisible();
    await expect(rate).toHaveValue("50");
  });
});

test("every address of the first interface still leads somewhere", async ({ page }) => {
  for (const [from, to] of Object.entries(OLD_ROUTES)) {
    await page.goto(from.replace(":modelId", "xgboost"));
    await expect(page).toHaveURL(new RegExp(`${to}$`));
  }
});

test("a link to a section scrolls to it below the header", async ({ page }) => {
  await open(page, "/evidence#held-out");
  await expect(page.locator("#held-out h2")).toBeInViewport();
});

test("the charts draw", async ({ page }) => {
  await open(page, "/decide");
  await expect(page.locator("svg.recharts-surface path.recharts-line-curve")).toHaveCount(1);
  await open(page, "/evidence");
  await expect(page.locator("svg.recharts-surface")).toHaveCount(5);
});

test("a shared link opens with the same answer", async ({ page }) => {
  await open(page, "/decide");
  await page.getByRole("textbox", { name: "Offers that work" }).fill("50");
  await expect(page).toHaveURL(/\?success=50$/);
  await expect(page.getByText(/^Contact [\d,]+ of/)).not.toHaveText(/2,918/);
  const answer = await page.getByText(/^Contact [\d,]+ of/).textContent();
  const other = await page.context().newPage();
  await open(other, page.url());
  await expect(other.getByText(/^Contact [\d,]+ of/)).toHaveText(answer!);
});

test("a customer is scored by the live API", async ({ page }) => {
  await open(page, "/customer");
  await page.getByLabel("Months as a customer").fill("3");
  const reply = page.waitForResponse((r) => r.url().endsWith("/predict") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Score this customer" }).click();
  const { probability } = await (await reply).json();
  await expect(page.getByText(`${(probability * 100).toFixed(1)}%`)).toBeVisible();
  await expect(page.getByRole("heading", { name: "What moved the score" })).toBeVisible();
});

test("the site does not offer what the server forbids", async ({ page }) => {
  await open(page, "/");
  await expect(page.getByText(/run the pipeline|upload/i)).toHaveCount(0);
  await page.goto("/run");
  await expect(page.locator("h1")).toHaveText("Page not found");
});

test.describe("with the keyboard on a phone", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  test("the menu opens, closes with Escape and leads to a page that takes the focus", async ({ page }) => {
    await open(page, "/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to the content" })).toBeFocused();
    const menu = page.getByRole("button", { name: "Menu" });
    await menu.focus();
    await page.keyboard.press("Enter");
    const evidence = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Evidence" });
    await expect(evidence).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(evidence).toBeHidden();
    await page.keyboard.press("Enter");
    await evidence.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toHaveText("Why the answer can be trusted");
    await expect(evidence).toBeHidden();
    await expect(page.getByRole("main")).toBeFocused();
  });
});

test.describe("scoring on a small phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("brings the new probability onto the screen", async ({ page }) => {
    await open(page, "/customer");
    await page.getByLabel("Months as a customer").fill("3");
    const reply = page.waitForResponse((r) => r.url().endsWith("/predict") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Score this customer" }).click();
    const { probability } = await (await reply).json();
    await expect(page.getByText(`${(probability * 100).toFixed(1)}%`)).toBeInViewport();
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, colorScheme: "light" });

  test("the theme changes with one touch, without opening the menu", async ({ page }) => {
    await open(page, "/");
    const button = page.getByRole("banner").getByRole("button", { name: "Dark theme" });
    await expect(button).toBeInViewport({ timeout: 3000 });
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await button.click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: "test-results/pages/home-phone-dark.png" });
    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });
});

test.describe("for a visitor whose system is dark", () => {
  test.use({ colorScheme: "dark" });

  test("the site is dark until they choose light, and remembers it", async ({ page }) => {
    await open(page, "/about");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: "test-results/pages/about-dark.png", fullPage: true });
    // Paper is white in both themes, so the text on it has to be dark.
    await page.emulateMedia({ media: "print", colorScheme: "dark" });
    const [red] = (await page.locator("body").evaluate((e) => getComputedStyle(e).color)).match(/\d+/g)!;
    expect(Number(red)).toBeLessThan(60);
    await page.emulateMedia({ media: null, colorScheme: "dark" });
    await open(page, "/decide");
    await page.screenshot({ path: "test-results/pages/decide-dark.png", fullPage: true });
    await page.getByRole("button", { name: "Light theme" }).click();
    await page.reload();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });
});
