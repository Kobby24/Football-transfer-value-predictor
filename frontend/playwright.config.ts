import { defineConfig, devices } from "@playwright/test";

const python = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

// Runs against the production build, served by the real backend on its own port.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:8123", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 760 } } },
  ],
  webServer: {
    command: `${python} -m backend.run prod --port 8123`,
    cwd: "..",
    url: "http://127.0.0.1:8123/api/health",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
