// Smoke test for Chart School in a real browser (Playwright + Chromium).
// Run: node tests/smoke.mjs   (needs the playwright package; set PW_CHROMIUM to use a custom browser)
// Serves this folder on a local port, restores Levels 1-2, then checks the Today screen, the daily page
// rotation, a Today session, the journal page, the streak grace day and phone layout. Fails on any page error.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = createRequire("/usr/lib/node_modules/")("playwright"); }
const { chromium, devices } = pw;
const root = new URL("..", import.meta.url).pathname;
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".css": "text/css" };
const srv = createServer(async (q, r) => { try { let p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); if (p.endsWith("/")) p += "index.html";
  if (p.includes("..")) throw 0; const b = await readFile(join(root, p)); r.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }); r.end(b); } catch { r.writeHead(404); r.end(); } });
await new Promise(ok => srv.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${srv.address().port}/index.html`;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
let fails = 0; const errors = [];
const ok = (cond, msg) => { console.log((cond ? "  ✓ " : "  ✗ ") + msg); if (!cond) fails++; };
async function ctxFor(dev, state) { const c = await browser.newContext({ ...dev, ...(state ? { storageState: state } : {}) });
  await c.route(/binance|coinbase|supabase|tradingview/, r => r.abort()); return c; }
const watch = p => p.on("pageerror", e => { errors.push(e.message); if (process.env.SMOKE_STACK) console.log("PAGE ERROR", e.stack); });
// change the saved progress before the app's own scripts run (the app saves on exit, so editing after load gets overwritten)
async function withState(c, fn, arg) { await c.addInitScript(([src, a]) => { if (sessionStorage.getItem("cs-test-done")) return; sessionStorage.setItem("cs-test-done", "1");
  const s = JSON.parse(localStorage.getItem("chartschool-l1") || "{}"); (0, eval)("(" + src + ")")(s, a); s.t = Date.now() + 5000; localStorage.setItem("chartschool-l1", JSON.stringify(s)); }, [fn.toString(), arg]); }
const ymd = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const dismiss = async p => { for (let i = 0; i < 15; i++) { const b = p.locator(".celebrate button.primary").first(); if (!(await b.count())) break; await b.dispatchEvent("click"); await p.waitForTimeout(250); } };

console.log("Setup: restore Levels 1-2 and lessons up to 20");
const c0 = await ctxFor({ viewport: { width: 1280, height: 860 } }); const p0 = await c0.newPage(); watch(p0);
await p0.goto(base); await p0.evaluate(() => localStorage.setItem("cs-track", "crypto"));
await p0.goto(base + "#sync"); await p0.waitForTimeout(800);
await p0.locator(".restore .lvpick button", { hasText: "Levels 1–2" }).dispatchEvent("click");
await p0.locator(".restore .lvpick button").filter({ hasText: /Up to Lesson 20/ }).dispatchEvent("click");
await p0.locator(".restore button.primary").dispatchEvent("click"); await p0.waitForTimeout(400);
await p0.goto(base + "#home"); await p0.waitForTimeout(900); await dismiss(p0);
const seeded = await c0.storageState(); await c0.close();

console.log("Today screen (Mac)");
{ const c = await ctxFor({ viewport: { width: 1440, height: 900 } }, seeded); const p = await c.newPage(); watch(p);
  await p.goto(base + "#home"); await p.waitForTimeout(1200); await dismiss(p);
  ok(await p.locator("#start").count() === 1, "Start button is there");
  ok(/Today's page: /.test(await p.locator(".cs-fmt").textContent()), "today's page format is shown");
  ok(await p.locator(".lnodes .cs-trend path").count() >= 1, "level path is drawn as a trend line");
  ok(await p.locator(".cs-jbtn").count() === 1, "journal button is on Today");
  const font = await p.evaluate(() => getComputedStyle(document.querySelector(".hero")).fontFamily);
  ok(/Fraunces/.test(font), "titles use the journal type");
  await c.close(); }

console.log("Daily page rotation");
{ const names = new Set();
  for (let d = 0; d < 5; d++) { const c = await ctxFor({ viewport: { width: 1280, height: 860 } }, seeded); const p = await c.newPage(); watch(p);
    await p.clock.setFixedTime(new Date(2026, 11, 16 + d, 12)); await p.goto(base + "#home"); await p.waitForTimeout(700); await dismiss(p);
    names.add((await p.locator(".cs-fmt").textContent()).replace(/.*: /, "")); await c.close(); }
  ok(names.size >= 3, `formats change from day to day (${[...names].join(", ")})`); }

console.log("A Today session runs start to finish (phone, with Reduce Motion on: motion still plays)");
{ const c = await ctxFor({ ...devices["iPhone 13"], colorScheme: "dark", reducedMotion: "reduce" }, seeded); const p = await c.newPage(); watch(p);
  const yd = ymd(new Date(Date.now() - 864e5));
  await withState(c, (s, yd) => { s.streak = { n: 4, last: yd }; s.jr = [{ d: yd, t: Date.now() - 864e5, k: "today", f: "spot", r: 5, a: 10, m: 8 }]; }, yd);
  let tally = null, path = null, page = null;
  const shot = async n => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
  await p.goto(base + "#home"); await p.waitForTimeout(900); await dismiss(p);
  await p.locator("#start").dispatchEvent("click"); await p.waitForTimeout(500);
  let steps = 0, last = "", same = 0, sawDaily = false;
  for (let i = 0; i < 90; i++) { await dismiss(p);
    const sig = await p.evaluate(() => (document.querySelector(".sbar .score") || {}).textContent + "|" + (document.querySelector(".step") || {}).textContent?.slice(0, 60));
    if (/Today's page/i.test(sig)) sawDaily = true;
    if (sig === last) { same++; if (same > 30) break; } else { same = 0; last = sig; steps++; }
    if (!tally && await p.locator(".sfx").count()) { tally = await p.evaluate(() => [document.querySelectorAll(".cs-tally path").length, document.querySelectorAll(".cs-tally .slash.new").length, document.getAnimations().length]); await p.waitForTimeout(1100); await shot("streak"); }
    if (!path && await p.locator(".cs-lp").count()) { path = await p.evaluate(() => [document.querySelectorAll(".cs-lp .me").length, document.querySelectorAll(".cs-lp .leg").length]); await p.waitForTimeout(2700); await shot("lesson"); }
    if (!page && await p.locator(".cs-file .pg").count()) { await p.waitForTimeout(1900); await shot("page"); page = await p.evaluate(() => { const e = JSON.parse(localStorage.getItem("chartschool-l1")).jr.pop(); return { big: document.querySelector(".cs-big").textContent, want: e.a ? Math.round(100 * e.r / e.a) + "%" : e.m + " min", over: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth }; }); }
    if (!(await p.locator(".sbar").count())) break;
    const opt = p.locator(".step button.opt:not([disabled]):not([hidden])").first();
    const act = p.locator(".step .row > button:not(.primary):not(.ghost):not(.whybtn):not([disabled])").first();
    const nx = p.locator(".step button.primary:visible").last();
    const conf = p.locator(".step button.cbtn:visible").first();
    if (await conf.count()) await conf.dispatchEvent("click");
    else if (await opt.count() && await opt.isVisible()) await opt.dispatchEvent("click");
    else if (await act.count()) await act.dispatchEvent("click");
    else if (await p.locator(".step textarea").count() && await nx.count()) await nx.dispatchEvent("click");
    else if (await nx.count()) await nx.dispatchEvent("click");
    else { const skip = p.locator(".step button", { hasText: /Skip|Show/ }).first(); if (await skip.count()) await skip.dispatchEvent("click"); else { const cv = p.locator(".step canvas").first(); if (await cv.count()) { const bb = await cv.boundingBox(); await p.mouse.click(bb.x + bb.width * .6, bb.y + bb.height * .4); } } }
    await p.waitForTimeout(350); }
  if (process.env.DEBUG) { console.log("    last screen:", last); await p.screenshot({ path: "/tmp/stuck.png" }); console.log(await p.evaluate(() => [...document.querySelectorAll(".step button")].map(b => b.textContent + (b.disabled ? "[d]" : "") + (b.offsetParent ? "" : "[h]") + "<" + b.className + ">").join(" | "))); }
  ok(steps > 8, `went through ${steps} steps`);
  const jrN = await p.evaluate(() => (JSON.parse(localStorage.getItem("chartschool-l1") || "{}").jr || []).length);
  ok(jrN === 2, "finishing the session adds a journal page");
  ok(sawDaily, "the day's page was part of the session");
  ok(tally && tally[0] === 5 && tally[1] === 1 && tally[2] > 0, `day 5 draws the fifth tally mark (${tally})`);
  ok(path && path[0] === 1 && path[1] === 1, `finishing the lesson inks the level path (${path})`);
  ok(page && page.big === page.want, `the filed page ends on the real score (${page && page.big} = ${page && page.want})`);
  ok(page && page.over <= 1 && page.wide <= 1, `the filed page fits the phone screen (${page && page.over}px over)`);
  await c.close(); }

console.log("Journal page and skill chart");
{ const c = await ctxFor({ viewport: { width: 1440, height: 900 } }, seeded); const p = await c.newPage(); watch(p);
  const t0 = Date.now() - 6 * 864e5; const jr = [];
  for (let i = 0; i < 6; i++) jr.push({ d: ymd(new Date(t0 + i * 864e5)), t: t0 + i * 864e5, k: "today", f: "chart", r: 6 + i, a: 10, m: 9, l: 18 + (i % 3), lt: "<img src=x onerror=alert(1)>" });
  await withState(c, (s, jr) => { s.jr = jr; }, jr);
  await p.goto(base + "#journal"); await p.waitForTimeout(900);
  ok(await p.locator(".cs-skill g").count() === 6, "skill chart has one candle per day");
  ok(await p.locator(".cs-page").count() === 6, "six journal pages");
  ok(await p.locator(".cs-page img").count() === 0, "page titles are shown as text, never as HTML");
  await c.close(); }

console.log("Streak grace day");
{ const c = await ctxFor({ viewport: { width: 1280, height: 860 } }, seeded); const p = await c.newPage(); watch(p);
  await withState(c, (s, last) => { s.streak = { n: 5, last }; }, ymd(new Date(Date.now() - 2 * 864e5)));
  await p.goto(base + "#home"); await p.waitForTimeout(700); await dismiss(p);
  ok(/^5/.test(await p.locator("#streak").innerText()) && await p.locator("#streak.grace").count() === 1, "a missed day shows the streak kept by the grace day");
  await c.close(); }

console.log("What would you do? reveal (phone, dark)");
{ const c = await ctxFor({ ...devices["iPhone 13"], colorScheme: "dark" }, seeded); const p = await c.newPage(); watch(p);
  await p.goto(base + "#floor"); await p.waitForTimeout(700); await dismiss(p);
  await p.locator("button.door", { hasText: "What would you do" }).dispatchEvent("click"); await p.waitForTimeout(400);
  for (let i = 0; i < 6 && !(await p.locator("canvas.scen").count()); i++) { await p.locator(".step button.primary").last().dispatchEvent("click"); await p.waitForTimeout(400); }
  await p.waitForTimeout(800);
  const H = () => p.evaluate(() => Math.round(document.querySelector("canvas.scen").getBoundingClientRect().height));
  const hs = [await H()]; await p.locator(".step .row button", { hasText: "Buy" }).dispatchEvent("click");
  const t0 = Date.now(); while (Date.now() - t0 < 2500) { hs.push(await H()); await p.waitForTimeout(120); }
  ok(new Set(hs).size === 1, `chart keeps its size while the future plays (${[...new Set(hs)].join(", ")}px)`);
  const col = await p.evaluate(() => { const b = document.querySelector(".step .row button.picked"); if (!b) return null; const s = getComputedStyle(b); return [s.color, s.backgroundColor]; });
  ok(col && col[0] !== col[1], "the picked button's label is readable");
  await p.locator(".scskip").dispatchEvent("click").catch(() => {}); await p.waitForTimeout(600);
  const txt = await p.locator(".step .fb").innerText().catch(() => "");
  ok(/You (bought|sold|stood aside)/.test(txt) && !/would have ran/.test(txt), "feedback appears after the reveal, with correct wording");
  await c.close(); }

console.log("Phone layout");
{ const c = await ctxFor(devices["iPhone 13"], seeded); const p = await c.newPage(); watch(p);
  for (const hsh of ["home", "map", "floor", "notes", "journal"]) { await p.goto(base + "#" + hsh); await p.waitForTimeout(600); await dismiss(p);
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(w[0] <= w[1] + 1, `#${hsh} has no sideways scroll (${w[0]}/${w[1]})`); }
  await c.close(); }

const real = errors.filter(e => !/Failed to fetch|NetworkError|net::/.test(e));
ok(real.length === 0, "no page errors" + (real.length ? ": " + [...new Set(real)].slice(0, 5).join(" | ") : ""));
await browser.close(); srv.close();
console.log(fails ? `FAIL: ${fails} check(s) failed` : "PASS: all checks passed");
process.exit(fails ? 1 : 0);
