import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/docker",
  outputDir: "./docker-test-results",
  workers: 1,
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.TEST_FRONTEND_URL,
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    launchOptions: {
      args: [
        "--no-proxy-server",
        "--host-resolver-rules=MAP frontend.darfoundation.test 127.0.0.1, MAP backend.darfoundation.test 127.0.0.1",
      ],
    },
  },
})
