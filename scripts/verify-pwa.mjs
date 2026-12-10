import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = process.argv[2];
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(base);
  await page.getByRole("heading", { name: "BTC AI Analyzer" }).waitFor();
  await page.getByText("7モデルのウォークフォワード比較").waitFor();
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  assert.equal(scope, base);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const manifest = await context.request.get(new URL("manifest.webmanifest", base).href);
  assert.equal((await manifest.json()).display, "standalone");
  await page.screenshot({ path: "test-results/iphone-static-pwa.png" });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("heading", { name: "オフライン", exact: true }).waitFor();
  console.log("Static subpath, PWA scope, manifest and offline navigation verified.");
} finally {
  await browser.close();
}
