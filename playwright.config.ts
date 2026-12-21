import { defineConfig } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3211";

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./test-results",
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    reducedMotion: "reduce",
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev -- --hostname 127.0.0.1 --port 3211",
        url: baseURL,
        reuseExistingServer: false,
        env: {
          METERLINE_DEV_STORAGE: "memory",
          METERLINE_DEV_PRICE_ALERT_PREVIEW: "false",
          METERLINE_INTAKE_DEV_MOCK: "false",
          METERLINE_INTAKE_API_KEY: "",
          METERLINE_EMAIL_PROVIDER: "disabled",
          CRON_SECRET: "",
        },
        timeout: 90_000,
      },
});
