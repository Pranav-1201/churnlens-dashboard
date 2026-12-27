import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import path from "path";

// https://vitejs.dev/config/
// Vite compiles the React files itself, so there is no React plugin. In "npm run dev" a change
// therefore reloads the page instead of swapping the component in place.
export default defineConfig({
  plugins: [
    {
      // "vite preview" (the browser tests) sends the worker's policy the way the host does.
      name: "worker-policy",
      configurePreviewServer(server) {
        const rule = readFileSync("public/_headers", "utf8").match(/^\/own-data-worker\.js\s+Content-Security-Policy: (.+?)\s*$/m);
        if (!rule) throw new Error("public/_headers has no policy for /own-data-worker.js");
        server.middlewares.use("/own-data-worker.js", (_request, response, next) => {
          response.setHeader("Content-Security-Policy", rule[1]);
          next();
        });
      },
    },
  ],
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  // The browsers Vite 5 built for. Vite 8 would drop iPhones older than iOS 16.4.
  build: { target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"] },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
});
