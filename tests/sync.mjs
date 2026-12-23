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
  async "Phone and Mac progress combine"() {
    const pin = (id, n, x) => ({ id, n, slide: null, seen: false, qi: -1, kind: null, ...x }), grp = (t, ...items) => ({ t, lv: 1, items });
    const today = await (async () => { const p = await device({}); const d = await p.evaluate(() => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }); await p.context().close(); return d; })();
    const phone = { t: now + 9e5, done: { l1: true }, cards: {}, best: {}, kst: { trend: [1, 1], sr: [9, 5] }, calib: { sure: [1, 1], guess: [4, 2] }, scen: { n: 1, r: 1, good: 1 }, dayQ: { d: today, n: 3 }, recallMs: 5,
      study: { practice: grp(1, pin("both", 2), pin("phone", 3), pin("dupB", 6)), gate: grp(50, pin("newTry", 4)), gate2: grp(90) }, rp: { runs: [[1, 1, 1, 111]], best: 1 } };
    const mac = { t: now, done: { l2: true }, cards: {}, best: {}, kst: { trend: [40, 20], pivot: [10, 2] }, calib: { sure: [30, 20] }, scen: { n: 25, r: 12, good: 14 }, dayQ: { d: today, n: 11 }, recallMs: 900,
      study: { practice: grp(2, pin("both", 2, { seen: true, due: today, ck: 1 }), pin("mac", 5), pin("dupA", 6)), gate: grp(40, pin("oldTry", 7)), gate2: grp(80, pin("cleared", 9)) }, rp: { runs: [[2, 1, 1, 222], [3, 1, 1, 333]], best: 3 } };
    const C = cloud(phone), m = await device(mac, C); await m.goto(base + "#home"); await m.waitForTimeout(3500); const s = await saved(m), ids = g => (s.study?.[g]?.items || []).map(x => x.id);
    ok(s.done.l1 && s.done.l2, "finished lessons from both");
    ok(["both", "phone", "mac"].every(x => ids("practice").includes(x)), "study pins from both");
    ok(ids("practice").filter(x => /^dup/.test(x)).length === 1, "the same pin made on both devices appears once");
    ok((s.study.practice.items.find(x => x.id === "both") || {}).ck === 1, "a pin you already read stays read");
    ok(ids("gate").join() === "newTry" && !ids("gate2").length, "a newer test replaces the older test's pins");
    ok(JSON.stringify([s.kst.trend, s.kst.pivot, s.kst.sr]) === "[[40,20],[10,2],[9,5]]", "weak-spot scores keep the fuller record of each chart type");
    ok(JSON.stringify([s.calib.sure, s.calib.guess]) === "[[30,20],[4,2]]" && s.scen.n === 25, "confidence and scenario stats keep the fuller record");
    ok(s.dayQ.n === 11 && s.recallMs === 900, "today's count keeps the higher number");
    ok(s.rp.runs.map(x => x[3]).join() === "111,222,333" && s.rp.best === 3, "replay runs from both");
    const f = await device(phone, C); await f.goto(base + "#home"); await f.waitForTimeout(3500); await pull(m); await pull(f);
    const n = C.saves; await pull(m); await pull(f); await pull(m);
    ok(C.saves === n, "two open devices settle down instead of saving back and forth");
    const sort = o => o && typeof o === "object" && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, sort(o[k])])) : o;
    const a = await saved(m), b = await saved(f); ok(["study", "kst", "calib", "scen", "rp", "done"].every(k => JSON.stringify(sort(a[k])) === JSON.stringify(sort(b[k]))), "both devices end up the same"); },
  async "Leaving a session early keeps a journal page"() { const p = await device({ t: now, done: {}, cards: {}, best: {} });
    const leave = async how => { how === "Escape" ? await p.keyboard.press("Escape") : await p.locator(".sbar button", { hasText: "Exit" }).dispatchEvent("click"); await p.waitForTimeout(300); };
    await p.goto(base + "#l1"); await p.waitForTimeout(700); await leave("Exit");
    ok(!((await saved(p)).jr || []).length, "no page when nothing was answered");
    for (const how of ["Exit", "Escape"]) { const before = ((await saved(p)).jr || []).length; await p.goto(base + "#home"); await p.goto(base + "#l1"); await p.waitForTimeout(500);
      for (let i = 0; i < 30 && !(await p.locator(".step .opts .pick-good, .step .opts .pick-bad").count()); i++) { const o = p.locator(".step .opts button:not([disabled])").first(), n = p.locator(".step button.primary:visible").last();
        if (await o.count() && await o.isVisible()) await o.dispatchEvent("click"); else if (await n.count()) await n.dispatchEvent("click"); await p.waitForTimeout(320); }
      await p.waitForTimeout(400); await leave(how); const s = await saved(p), e = (s.jr || []).at(-1) || {};
      ok((s.jr || []).length === before + 1 && e.a >= 1 && e.l === 1, how + ": one page with the answers given"); ok((s.mins || {})[1] >= 1, how + ": study time counted"); } },
};
const only = process.argv[2];
for (const [name, run] of Object.entries(tests)) { if (only && !name.includes(only)) continue; console.log(name); try { await run(); } catch (e) { ok(false, "stopped: " + e.message.split("\n")[0]); } }
ok(errors.length === 0, "no page errors" + (errors.length ? ": " + [...new Set(errors)].slice(0, 5).join(" | ") : ""));
await browser.close(); srv.close();
console.log(fails ? `FAIL: ${fails} check(s) failed` : "PASS: all checks passed");
process.exit(fails ? 1 : 0);
