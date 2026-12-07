import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const data = mkdtempSync(join(tmpdir(), "datalens-browser-"));
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3310",
    headless: true,
    launchOptions: process.env.DATALENS_TEST_BROWSER
      ? { executablePath: process.env.DATALENS_TEST_BROWSER }
      : {},
  },
  webServer: [
    {
      command:
        "../backend/.venv/bin/uvicorn app.main:app --app-dir ../backend --host 127.0.0.1 --port 8310 --no-access-log",
      url: "http://127.0.0.1:8310/health",
      env: { DATALENS_DATA_DIR: data },
      reuseExistingServer: false,
    },
    {
      command: "npm run start -- --port 3310",
      env: {
        DATALENS_BACKEND_URL: "http://127.0.0.1:8310",
        DATALENS_ORIGINS: "http://127.0.0.1:3310",
      },
      url: "http://127.0.0.1:3310",
      reuseExistingServer: false,
      timeout: 120000,
    },
  ],
});
