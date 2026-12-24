import { readdirSync, readFileSync } from "node:fs";
import { test } from "@playwright/test";

const files: Record<string, string> = {
  "/app/backend/config.yaml": readFileSync("backend/config.yaml", "utf8"),
  "/app/data/telco_churn.csv": readFileSync("data/telco_churn.csv", "utf8"),
};
for (const f of readdirSync("backend/churn_intel").filter((f) => f.endsWith(".py")))
  files[`/app/backend/churn_intel/${f}`] = readFileSync(`backend/churn_intel/${f}`, "utf8");

for (const slower of [1, 4]) {
  test(`training in the browser, processor ${slower}x slower`, async ({ page }) => {
    test.setTimeout(400_000);
    page.on("console", (m) => console.log(`SPIKE ${slower}x ${m.text()}`));
    await page.goto("/about");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: slower });
    await page.addScriptTag({ url: "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.js" });
    await page.evaluate(async ([files, job]) => {
      const t0 = performance.now();
      const since = () => ((performance.now() - t0) / 1000).toFixed(1);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const py = await (window as any).loadPyodide();
      console.log(`python started ${since()} s`);
      await py.loadPackage(["numpy", "pandas", "scikit-learn", "pyyaml"], { messageCallback() {} });
      console.log(`packages ready ${since()} s`);
      for (const [name, text] of Object.entries(files)) {
        py.FS.mkdirTree(name.slice(0, name.lastIndexOf("/")));
        py.FS.writeFile(name, text);
      }
      py.setStdout({ batched: (s: string) => console.log(s) });
      await py.runPythonAsync(job);
      const got = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      console.log(`everything ${since()} s, heap ${Math.round(py._module.HEAP8.length / 1e6)} MB, downloads seen ${got.length}`);
    }, [files, readFileSync("e2e/job.py", "utf8")] as const);
  });
}
