import { defineConfig } from "vite";

// Data files live in ../public (written by the Python pipeline); base "./" so the build works on GitHub Pages.
export default defineConfig({
  base: "./",
  publicDir: "../public",
  build: { outDir: "../dist", emptyOutDir: true },
});
