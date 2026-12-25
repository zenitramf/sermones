import { defineConfig } from "@playwright/test";

// Tests the site as built: run `sermon rebuild` first.
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  timeout: 20_000,
  use: { baseURL: "http://localhost:4399", timezoneId: "America/Los_Angeles", serviceWorkers: "block" },
  webServer: { command: "node --disable-warning=ExperimentalWarning tests/serve.ts 4399", url: "http://localhost:4399", reuseExistingServer: false },
  projects: [
    { name: "phone", use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1200, height: 900 } } },
  ],
});
