// Saving and sync test for Chart School in a real browser, with a stand-in for Supabase (nothing leaves this computer).
// Run: node tests/sync.mjs   (same needs as smoke.mjs)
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

// one saved row, like the progress table; "saves" counts how often a device writes it
function cloud(row) { const C = { row: row ? { s: JSON.stringify(row), t: row.t } : null, saves: 0 };
  C.handle = async r => { const q = r.request(), H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (q.method() === "OPTIONS") return r.fulfill({ status: 200, headers: H });
    if (!new URL(q.url()).pathname.endsWith("/progress")) return r.abort();
    if (q.method() === "POST") { const d = q.postDataJSON(); C.row = { s: d.s, t: d.t }; C.saves++; return r.fulfill({ status: 201, headers: H, body: "" }); }
    return r.fulfill({ status: 200, headers: { ...H, "content-type": "application/json" }, body: JSON.stringify(C.row ? [C.row] : []) }); };
  return C; }
async function device(state, C) { const c = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await c.route(/binance|coinbase|tradingview|googleapis|gstatic|githubusercontent|supabase/, r => r.abort()); if (C) await c.route(/supabase/, C.handle);
  await c.addInitScript(([s, signedIn]) => { if (localStorage.getItem("cs-track")) return; localStorage.setItem("cs-track", "crypto"); localStorage.setItem("chartschool-l1", JSON.stringify(s));
    if (signedIn) localStorage.setItem("cs-sb-session", JSON.stringify({ at: "test", rt: "test", exp: Date.now() + 36e5, uid: "u1", email: "test" })); }, [state, !!C]);
  const p = await c.newPage(); p.on("pageerror", e => errors.push(e.message)); return p; }
const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem("chartschool-l1") || "{}"));
const pull = async p => { await p.evaluate(() => window.dispatchEvent(new Event("online"))); await p.waitForTimeout(2200); };
const L1 = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => ["l" + n, true]));
const now = Date.now();

const tests = {
  async "A sync during a level test leaves the test alone"() { const C = cloud(); const p = await device({ t: now, done: L1, cards: {}, best: {} }, C);
    await p.goto(base + "#gate"); await p.waitForTimeout(3500); await p.locator("button", { hasText: "Start the test" }).dispatchEvent("click"); await p.waitForTimeout(500);
    const r = JSON.parse(C.row.s); r.mins = { 1: 99 }; r.t = Date.now() + 1000; C.row = { s: JSON.stringify(r), t: r.t }; await pull(p);
    ok((await saved(p)).mins?.[1] === 99, "the other device's progress still arrives");
    ok(await p.locator("h3", { hasText: /^1 of 20/ }).count() === 1, "question 1 of 20 is still on screen"); },
};
const only = process.argv[2];
for (const [name, run] of Object.entries(tests)) { if (only && !name.includes(only)) continue; console.log(name); try { await run(); } catch (e) { ok(false, "stopped: " + e.message.split("\n")[0]); } }
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + [...new Set(errors)].slice(0, 5).join(" | ") : ""));
await browser.close(); srv.close();
console.log(fails ? `FAIL: ${fails} check(s) failed` : "PASS: all checks passed");
process.exit(fails ? 1 : 0);
