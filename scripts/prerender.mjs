// Writes every public page as HTML, so its text is there without JavaScript (roadmap Phase 6).
// Runs after both Vite builds; see "build" in package.json.
//   SITE_URL=https://example.com   optional: adds canonical links, the preview picture and a sitemap
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { loadEnv } from "vite";

const site = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
if (site && !/^https?:\/\/[^/\s"<>]+$/.test(site)) throw new Error(`SITE_URL must look like https://example.com, got: ${site}`);

// The store reads this when it is created on the server (src/stores/pipelineStore.ts).
globalThis.__CHURNLENS_RESULTS__ = JSON.parse(readFileSync("models/results_snapshot.json", "utf8"));
const { render, PUBLIC_PATHS } = await import(pathToFileURL(resolve("dist-ssr/entry-server.js")).href);

const data = readdirSync("dist/assets").filter((f) => /^results_snapshot-.*\.json$/.test(f));
if (data.length !== 1) throw new Error(`expected one results file in dist/assets, found ${data.length}`);

function replaceOnce(text, pattern, value) {
  if (text.split(pattern).length !== 2) throw new Error(`expected once in index.html: ${pattern}`);
  return text.replace(pattern, () => value);
}

// What a page may load and where it may send data. In the HTML itself, so that it holds on every
// host and in the browser tests. The API's address is read the way the app's build reads it.
const env = loadEnv("production", process.cwd(), "VITE_");
const api = new URL(env.VITE_API_URL || env.VITE_API_BASE_URL || "http://localhost:8000").origin;
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'", // the widths of the bars drawn into the HTML
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${api}`,
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const template = replaceOnce(
  replaceOnce(
    readFileSync("dist/index.html", "utf8"),
    '<meta charset="UTF-8" />',
    `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
  ),
  "</head>",
  `  <link rel="preload" href="/assets/${data[0]}" as="fetch" crossorigin />\n  </head>`,
);
/** Text of the first match, still escaped, so it can go into another tag. */
function textOf(html, pattern, path) {
  const text = html.match(pattern)?.[1].replace(/<!-- -->/g, "").trim();
  if (!text || /[<>]/.test(text)) throw new Error(`${path}: no plain text for ${pattern}`);
  return text;
}

for (const path of PUBLIC_PATHS) {
  const html = await render(path);
  if (/Loading the|did not load|Page not found|too old|NaN|undefined/.test(html)) throw new Error(`${path}: rendered without its content`);
  const title = `${textOf(html, /<h1[^>]*>([\s\S]*?)<\/h1>/, path)} | ChurnLens`;
  const lead = textOf(html, /<\/h1><p[^>]*>([\s\S]*?)<\/p>/, path);
  // Until the app takes over, a control would lose what is typed into it, so none can be used yet.
  const still = html.replace(/<(input|select|button)(?=[\s>])(?![^>]*\sdisabled)/g, '<$1 disabled=""');
  let out = replaceOnce(template, '<div id="root"></div>', `<div id="root">${still}</div>`);
  out = replaceOnce(out, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  out = replaceOnce(out, /<meta name="description"[^>]*>/, `<meta name="description" content="${lead}" />`);
  out = replaceOnce(out, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`);
  out = replaceOnce(out, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${lead}" />`);
  if (site) {
    const url = `${site}${path}`;
    const tags = [
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      `<meta property="og:image" content="${site}/preview.png" />`,
      '<meta property="og:image:alt" content="Customers by churn probability, with the line from which an offer pays" />',
    ];
    out = replaceOnce(out, "</head>", `  ${tags.join("\n    ")}\n  </head>`);
    out = replaceOnce(out, 'name="twitter:card" content="summary"', 'name="twitter:card" content="summary_large_image"');
  }
  writeFileSync(path === "/" ? "dist/index.html" : `dist${path}.html`, out);
}
// Any other address gets an empty page: the app then redirects an old address or says "Page not found".
writeFileSync("dist/404.html", replaceOnce(template, "</head>", '  <meta name="robots" content="noindex" />\n  </head>'));
if (site) {
  const urls = PUBLIC_PATHS.map((p) => `  <url><loc>${site}${p}</loc></url>`).join("\n");
  writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  writeFileSync("dist/robots.txt", `${readFileSync("dist/robots.txt", "utf8").trim()}\n\nSitemap: ${site}/sitemap.xml\n`);
}
rmSync("dist-ssr", { recursive: true });
console.log(`prerendered ${PUBLIC_PATHS.length} pages${site ? ` for ${site}` : " (no SITE_URL: no canonical links or sitemap)"}`);
