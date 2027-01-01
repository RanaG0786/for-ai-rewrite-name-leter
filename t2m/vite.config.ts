import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  test: { include: ["tests/**/*.test.ts"] },
  plugins: [react()],
  worker: { format: "es" },
  server: { allowedHosts: [".e2b.app"] },
  preview: { allowedHosts: [".e2b.app"] },
});
