import { expect, test } from "@playwright/test";

test("実データをiPhone幅で表示して時間足を切り替える", async ({ page }) => {
  const sockets: string[] = [];
  page.on("websocket", socket => socket.on("framereceived", frame => {
    sockets.push(String(frame.payload));
  }));
  await page.goto("/");
  await expect(page.locator(".price")).toContainText(/\d/, { timeout: 30_000 });
  await expect(page.locator(".chart canvas").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "ラインに切替" }).click();
  await expect(page.getByRole("button", { name: "ローソク足に切替" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "ローソク足に切替" }).click();
  await page.getByRole("button", { name: "日足", exact: true }).click();
  await expect(page.locator(".chart canvas").first()).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "test-results/iphone-13.png", fullPage: true });
  await expect.poll(() => sockets.some(frame => frame.includes("transactions_btc_jpy")), { timeout: 60_000 }).toBe(true);
});

test("実データの検証結果と仮想台帳をiPhone幅で使える", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "バックテスト", exact: true }).click();
  await expect(page.getByRole("heading", { name: "価格予測", exact: true })).toBeVisible();
  await expect(page.getByText("据え置き誤差", { exact: true })).toBeVisible();
  await expect(page.getByText("底値スコアの配点")).toBeVisible();
  await page.getByRole("button", { name: "仮想投資", exact: true }).click();
  await expect(page.locator("#paper .metric").filter({ hasText: "仮想現金" })).toContainText("¥1,000,000");
  await expect(page.locator(".price")).toContainText(/\d/, { timeout: 30_000 });
  await page.getByRole("button", { name: "仮想購入", exact: true }).click();
  await page.getByText("仮想取引履歴").click();
  await expect(page.getByRole("cell", { name: "購入", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("#paper .metric").filter({ hasText: "保有BTC" })).toContainText("0.01000000");
  await page.locator("#research").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/iphone-research.png" });
});

test("bitbank接続切断後に再購読して実ティッカーを受信する", async ({ page }) => {
  let connections = 0;
  let resumed = false;
  await page.routeWebSocket("wss://stream.bitbank.cc/**", socket => {
    const connection = ++connections;
    const upstream = socket.connectToServer();
    upstream.onMessage(frame => {
      socket.send(frame);
      if (!String(frame).includes('"room_name":"ticker_btc_jpy"')) return;
      if (connection === 1) {
        upstream.close();
        socket.close();
      } else resumed = true;
    });
  });
  await page.goto("/");
  await expect.poll(() => resumed, { timeout: 55_000 }).toBe(true);
  await expect(page.locator(".price")).toContainText(/\d/);
});
