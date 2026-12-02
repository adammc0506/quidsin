import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Football Predict front end, built separately from Tab & Tally into predict/dist.
export default defineConfig({
  root: resolve(import.meta.dirname, "web"),
  base: "/",
  plugins: [react()],
  build: { outDir: resolve(import.meta.dirname, "dist"), emptyOutDir: true },
});
