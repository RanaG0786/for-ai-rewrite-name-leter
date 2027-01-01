import { defineConfig } from "@playwright/test";

// CHROME_PATH: use a browser that is already on the machine instead of Playwright's download.
const executablePath = process.env.CHROME_PATH;

// LIVE_URL: test a published site instead of a local build.
const live = process.env.LIVE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 90000,
  use: {
    baseURL: live ?? "http://127.0.0.1:4173/",
    launchOptions: executablePath
      ? { executablePath, args: ["--no-sandbox", "--no-zygote", "--single-process"] }
      : {},
  },
  webServer: live ? undefined : { command: "npm run preview -- --port 4173 --strictPort", url: "http://127.0.0.1:4173" },
});
