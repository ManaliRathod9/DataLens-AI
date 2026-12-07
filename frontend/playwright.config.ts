import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const data = mkdtempSync(join(tmpdir(), "datalens-browser-"));
const backendPort = process.env.DATALENS_TEST_BACKEND_PORT || "8000";
const frontendPort = process.env.DATALENS_TEST_FRONTEND_PORT || "3000";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    headless: true,
    launchOptions: process.env.DATALENS_TEST_BROWSER
      ? { executablePath: process.env.DATALENS_TEST_BROWSER }
      : {},
  },
  webServer: [
    {
      command:
        `../backend/.venv/bin/uvicorn app.main:app --app-dir ../backend --host 127.0.0.1 --port ${backendPort} --no-access-log`,
      url: `http://127.0.0.1:${backendPort}/health`,
      env: { DATALENS_DATA_DIR: data },
      reuseExistingServer: false,
    },
    {
      command: `npm run start -- --port ${frontendPort}`,
      env: {
        DATALENS_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
        DATALENS_ORIGINS: `http://127.0.0.1:${frontendPort}`,
      },
      url: `http://127.0.0.1:${frontendPort}`,
      reuseExistingServer: false,
      timeout: 120000,
    },
  ],
});
