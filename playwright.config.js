const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "tradebpt/e2e",
  timeout: 30000,
  fullyParallel: false,
  use: {
    baseURL: "http://127.0.0.1:8766",
    headless: true
  },
  webServer: {
    command: "python3 -m http.server 8766 --directory .",
    url: "http://127.0.0.1:8766/tradebpt/",
    reuseExistingServer: false,
    timeout: 15000
  }
});
