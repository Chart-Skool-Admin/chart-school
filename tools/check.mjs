// Syntax check: compiles every inline <script> in the HTML pages and sw.js without running them.
// Run: node tools/check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
let bad = 0, n = 0;
for (const f of ["index.html", "landing.html"]) {
  const html = readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g; let m;
  while ((m = re.exec(html))) { n++; const line = html.slice(0, m.index).split("\n").length;
    try { new vm.Script(m[1], { filename: `${f}:${line}` }); } catch (e) { bad++; console.error(`${f} script at line ${line}: ${e.message}`); } }
}
for (const f of ["sw.js"]) { n++; try { new vm.Script(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f }); } catch (e) { bad++; console.error(`${f}: ${e.message}`); } }
console.log(bad ? `FAIL: ${bad} of ${n} scripts have syntax errors` : `OK: ${n} scripts compile`);
process.exit(bad ? 1 : 0);
