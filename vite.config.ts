import { defineConfig } from "vite";
import path from "path";

// https://vitejs.dev/config/
// Vite compiles the React files itself, so there is no React plugin. In "npm run dev" a change
// therefore reloads the page instead of swapping the component in place.
export default defineConfig({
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
