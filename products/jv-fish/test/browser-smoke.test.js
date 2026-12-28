"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { createPinnedEgressProxy, resolvePinned } = require("../security/egress-proxy");

test("Chromium automates a public website through the pinned-IP proxy", { timeout: 60000 }, async () => {
  const proxy = createPinnedEgressProxy();
  let browser;
  try {
    const proxyUrl = await proxy.listen();
    browser = await chromium.launch({
      headless: true,
      proxy: { server: proxyUrl, bypass: "" },
      args: ["--no-sandbox", "--disable-quic", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]
    });
    const page = await browser.newPage();
    await page.goto("https://example.com", { waitUntil: "domcontentloaded", timeout: 30000 });
    assert.match(await page.title(), /Example Domain/);
    assert.match(await page.locator("body").innerText(), /Example Domain/);
    const links = await page.locator("a[href]").evaluateAll(nodes => nodes.map(node => node.href));
    assert.ok(links.some(link => link.includes("iana.org")));
    await assert.rejects(() => resolvePinned("127.0.0.1"));
    await assert.rejects(() => resolvePinned("localhost"));
  } finally {
    if (browser) await browser.close();
    await proxy.close();
  }
});
