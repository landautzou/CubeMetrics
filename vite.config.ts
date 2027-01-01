/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { offline } from "./tools/offline/offline";
import { setupFiles } from "./tools/setup-files/setupFiles";

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), setupFiles(), offline()],
  // cubing.js starts its scramble search in a web worker; pre-bundling hides the
  // worker file from it (404), so serve the package as-is.
  optimizeDeps: { exclude: ["cubing"] },
  worker: { format: "es" },
  // Vite's preload helper touches `document`; chunks shared with cubing.js's
  // scramble worker would crash it ("document is not defined") in production.
  build: {
    modulePreload: false,
    rolldownOptions: {
      input: { index: "index.html", phone: "phone.html" },
      output: {
        // Keep the worker's imports out of the entry chunk, so loading them
        // never runs the app's startup code inside the worker.
        codeSplitting: {
          groups: [
            { name: "preload-helper", test: /preload-helper/ },
            { name: "cubing", test: /node_modules[\\/]cubing/ },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    testTimeout: 15_000,
    globals: true,
    // Without this a test that reads app.css gets an empty file.
    css: { include: [/app\.css/] },
    setupFiles: ["./src/test-setup.ts"],
  },
});
