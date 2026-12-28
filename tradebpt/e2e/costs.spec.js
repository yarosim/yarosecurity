const { test, expect } = require("@playwright/test");

/* Known example, not a live fill and not a performance claim.
   Mid $1.00, ticket $1,000, pool liquidity $100,000.
   Constant-product estimate: impact = 1000 / (100000/2) = 2%.
   Defaults: fee 1.25% per side, slippage 0.50% per side, network $0.
   Buy fill = 1 * (1 + 0.005 + 0.02) = 1.025. Fee = $12.50. */
const EXAMPLE = {
  price: 1,
  notional: 1000,
  liquidityUsd: 100000,
  costs: { feePct: 1.25, slipPct: 0.5, networkUsd: 0, maxPoolPct: 2 }
};

async function mockPublicApis(page) {
  await page.route("https://api.coingecko.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        bitcoin: { usd: 50000, usd_24h_change: 1.2 },
        ethereum: { usd: 3000, usd_24h_change: -0.4 },
        solana: { usd: 140, usd_24h_change: 0.8 },
        ripple: { usd: 0.6, usd_24h_change: 0.1 },
        cardano: { usd: 0.4, usd_24h_change: 0.2 },
        dogecoin: { usd: 0.1, usd_24h_change: -1 },
        chainlink: { usd: 12, usd_24h_change: 0.3 },
        "avalanche-2": { usd: 20, usd_24h_change: 0.5 },
        litecoin: { usd: 80, usd_24h_change: 0.1 },
        polkadot: { usd: 5, usd_24h_change: -0.2 }
      })
    });
  });
  await page.route("https://api.kraken.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ error: [], result: {} }) });
  });
  await page.route("https://s3.tradingview.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "/* mocked TradingView embed */" });
  });
  await page.route("https://www.tradingview.com/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "text/plain", body: "" });
  });
}

test("cost model math: fee + slippage + impact on a known example", async ({ page }) => {
  await page.goto("/tradebpt/desk.html");
  const result = await page.evaluate((example) => {
    return window.TraderFloCosts.quote({
      side: "buy",
      price: example.price,
      notional: example.notional,
      liquidityUsd: example.liquidityUsd,
      costs: example.costs
    });
  }, EXAMPLE);

  expect(result.ok).toBeTruthy();
  expect(result.impactPct).toBeCloseTo(2, 8);
  expect(result.totalSlipPct).toBeCloseTo(2.5, 8);
  expect(result.fillPrice).toBeCloseTo(1.025, 8);
  expect(result.feeUsd).toBeCloseTo(12.5, 8);
  expect(result.networkUsd).toBe(0);
  expect(result.poolSharePct).toBeCloseTo(1, 8);
  expect(result.breakEvenMovePct).toBeGreaterThan(5);
  expect(result.label).toMatch(/Simulated, not financial advice/);
});

test("liquidity warning blocks a ticket above the pool-share cap", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("traderflo_intro_v1", "done");
  });
  await mockPublicApis(page);

  const token = "So11111111111111111111111111111111111111112";
  const pair = {
    chainId: "solana",
    pairAddress: "Pair111111111111111111111111111111111111111",
    dexId: "raydium",
    priceUsd: "1.00",
    marketCap: 200000,
    liquidity: { usd: 10000 },
    volume: { h1: 5000, h24: 20000 },
    priceChange: { m5: 1, h1: 2 },
    pairCreatedAt: Date.now() - 3600000,
    baseToken: { address: token, symbol: "TEST", name: "Test Token" }
  };

  await page.route("https://api.dexscreener.com/**", async (route) => {
    const url = route.request().url();
    if (url.indexOf("token-profiles") >= 0 || url.indexOf("token-boosts") >= 0) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ chainId: "solana", tokenAddress: token }])
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([pair]) });
  });
  await page.route("https://api.geckoterminal.com/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: [] })
    });
  });
  await page.route("https://api.rugcheck.xyz/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ risks: [], score: 1 }) });
  });

  await page.goto("/tradebpt/desk.html");
  await expect(page.getByRole("button", { name: "TEST" })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "TEST" }).click();
  await page.locator("#manual-usd").fill("500");
  await expect(page.locator("#liq-warn")).toBeVisible();
  await expect(page.locator("#liq-warn")).toContainText(/pool liquidity|pool share|2%/i);
  await page.locator("#paper-buy").click();
  await expect(page.locator("#trade-msg")).toContainText(/blocked|exceeds|pool/i);
});

test("markets page loads with no console errors and the simulated label", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await mockPublicApis(page);
  await page.goto("/tradebpt/");
  await expect(page.locator(".disclaimer")).toContainText("Simulated");
  await expect(page.locator(".disclaimer")).toContainText("not financial advice");
  await expect(page.locator("#quote-status")).toContainText(/CoinGecko|prices|Source/i, { timeout: 10000 });
  expect(errors, errors.join("\n")).toEqual([]);
});
