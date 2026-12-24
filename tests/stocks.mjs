// Stock chart test for Chart School in a real browser, with made-up "latest prices" (nothing is downloaded).
// Run: node tests/stocks.mjs   (same needs as smoke.mjs)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = createRequire("/usr/lib/node_modules/")("playwright"); }
const root = new URL("..", import.meta.url).pathname;
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png" };
const srv = createServer(async (q, r) => { try { let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (p.includes("..")) throw 0; const b = await readFile(join(root, p)); r.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(ok => srv.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${srv.address().port}/index.html`;
const browser = await pw.chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
let fails = 0; const errors = [];
const ok = (cond, msg) => { console.log((cond ? "  ✓ " : "  ✗ ") + msg); if (!cond) fails++; };

const window = {}; (0, eval)("(function(window){" + await readFile(join(root, "stocks-data.js"), "utf8") + "})")(window);
const baked = window.RW_STOCKS.sets.find(s => s.s === "SPY" && s.iv === "30"), bakedEnd = baked.t0 + baked.b.at(-1)[0] * baked.st;
// 30 half-hour candles starting `days` after the baked history ends, all near $900 so they are easy to tell apart
const latest = days => ({ t: Date.UTC(2026, 11, 22, 21, 46), sets: [{ s: "SPY", iv: "30", t0: bakedEnd + days * 864e5, st: 18e5, b: Array.from({ length: 30 }, (_, i) => [i, 900, 901, 899, 900, 10]) }] });

async function chart(live, dev) { const c = await browser.newContext({ timezoneId: "Europe/Madrid", ...(dev || { viewport: { width: 1280, height: 860 } }) });
  await c.route(/binance|coinbase|tradingview|googleapis|gstatic|supabase/, r => r.abort());
  await c.route(/githubusercontent/, r => live ? r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "application/json" }, body: JSON.stringify(live) }) : r.abort());
  await c.addInitScript(() => { localStorage.setItem("cs-track", "stocks"); localStorage.setItem("chartschool-l1", JSON.stringify({ t: 1, done: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => ["l" + n, true])), cards: {}, best: {}, tv: { chart: { sym: "SPY", iv: "30" } } }));
    // note every price label the chart draws, to see which candles are on it
    window.__txt = new Set(); const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__txt.add(String(t)); return f.call(this, t, ...a); }; });
  const p = await c.newPage(); p.on("pageerror", e => errors.push(e.message)); await p.goto(base + "#chart"); await p.waitForTimeout(1800); return p; }
// the lowest price on the axis: old SPY prices are far below the made-up $900
const lowest = p => p.evaluate(() => Math.min(...[...window.__txt].map(t => +t.replace(/[$,]/g, "")).filter(n => n > 50 && n < 5000)));

const tests = {
  async "A long hole between old and new candles is never drawn"() {
    ok(await lowest(await chart(latest(1))) < 800, "one day apart: old and new candles are both there");
    ok(await lowest(await chart(latest(4))) < 800, "a holiday weekend apart: both are still there");
    ok(await lowest(await chart(latest(20))) > 800, "20 days apart: only the new candles are drawn"); },
  async "The chart says when its prices were made"() {
    const p = await chart(latest(1)); ok(/updated 22 Dec 22:46/.test(await p.locator(".mccard").innerText()), "Mac: shows the time of the price file, in local time");
    const f = await chart(latest(1), pw.devices["iPhone 13"]); ok(await f.getByText(/updated 22 Dec 22:46/).first().isVisible(), "phone: the same time is visible on the chart screen");
    const w = await f.evaluate(() => [document.documentElement.scrollHeight, innerHeight]); ok(w[0] <= w[1] + 1, `phone: the chart still fits the screen (${w.join("/")})`);
    if (process.env.SHOT) await f.screenshot({ path: process.env.SHOT });
    const o = await chart(null); ok(/Saved prices, to \d+ \w+ \d+/.test(await o.locator(".mccard").innerText()), "offline: says the prices are saved ones, and from when"); },
};
for (const [name, run] of Object.entries(tests)) { console.log(name); try { await run(); } catch (e) { ok(false, "stopped: " + e.message.split("\n")[0]); } }
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + [...new Set(errors)].slice(0, 5).join(" | ") : ""));
await browser.close(); srv.close();
console.log(fails ? `FAIL: ${fails} check(s) failed` : "PASS: all checks passed");
process.exit(fails ? 1 : 0);
