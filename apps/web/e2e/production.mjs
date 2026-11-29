// Browser test of the production plan page: run `pnpm --filter @xstruc/web build` first, then
// `node e2e/production.mjs [outDir]`. Starts `next start`, opens /production in headless Chromium (software WebGL) and
// checks the F1 block draws with its cage, the steps move (the hold point, the pour, the lift), the measurements turn
// off, F2 loads from the address, the bed planner recalculates, the drawings are drawn, no errors.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] || "e2e-out";
mkdirSync(out, { recursive: true });
const port = 3500 + Math.floor(Math.random() * 300);
const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: new URL("..", import.meta.url).pathname, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, stdio: "ignore" });
const fail = async msg => { console.error("e2e production: FAIL\n  " + msg); server.kill(); process.exit(1); };
const url = "http://127.0.0.1:" + port + "/production";
for (let i = 0; ; i++) { try { if ((await fetch(url)).ok) break; } catch {} if (i > 60) await fail("next start did not come up"); await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
const errors = [];
page.on("console", m => { if (m.type() === "error" && !/\/favicon\.ico$/.test(m.location().url)) errors.push(m.text() + " " + m.location().url); });   // a full Chrome asks for a favicon; the app has none
page.on("pageerror", e => errors.push(e.message));
await page.goto(url);
await page.waitForFunction(() => window.xstrucMould && window.xstrucMould.state().block === "F1", null, { timeout: 20000 }).catch(() => fail("the 3D view did not load the F1 block"));
await page.waitForTimeout(800);
const painted = () => page.evaluate(() => {
  const c = document.querySelector("[data-testid=mould-viewer] canvas"), g = document.createElement("canvas");
  g.width = c.width; g.height = c.height; const x = g.getContext("2d"); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200) n++;   // the canvas is clear where nothing is drawn (the backdrop is the page's)
  return n / (d.length / 16);
});
const text = sel => page.textContent(sel);
const state = () => page.evaluate(() => window.xstrucMould.state());

// step 1 of F1: the bed and the release, the header's figures from the engine's cage
const s1 = await state(), meta = await text("[data-testid=production-meta]"), ink1 = await painted();
console.log("F1 step 1:", JSON.stringify({ ...s1, ink: +ink1.toFixed(3), meta }));
if (!/2650 × 900 × 350/.test(meta) || !/228 blocks/.test(meta) || !/64 bars, 81\.40 kg/.test(meta)) await fail("the header should give F1's block, quantity and cage: " + meta);
if (s1.bars !== 64 || s1.step !== 0 || s1.shown.includes("cage") || !s1.shown.includes("rel") || s1.labels !== 2 || s1.dims !== 2 || ink1 < 0.05) await fail("step 1 should show the bed and release only, with 2 labels and 2 measurements");
if (!/Step 1 of 12/.test(await text("[data-testid=step-badge]"))) await fail("the badge should say step 1 of 12");
await page.screenshot({ path: out + "/production-f1-step1.png", fullPage: true });

// on to the cage lowered in, the hold point, the pour
for (let i = 0; i < 5; i++) await page.click("text=Next step →");
await page.waitForTimeout(900);
const s6 = await state();
if (s6.step !== 5 || !s6.shown.includes("cage") || !s6.shown.includes("sides") || !s6.shown.includes("ends")) await fail("step 6 should show the cage in the mould: " + JSON.stringify(s6));
await page.screenshot({ path: out + "/production-f1-cage.png" });
await page.click("[data-testid=steps] >> text=Pre-pour check");
if (!/HOLD POINT/.test(await text("[data-testid=step-badge]"))) await fail("step 8 is the hold point");
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
const card = await text("[data-testid=step-card]");
if (!/Pour and vibrate/.test(card) || !/Order 0\.87 m³ per block \(0\.824 m³ net/.test(card)) await fail("step 9 should give F1's concrete order: " + card.slice(0, 200));
if (!(await state()).shown.includes("conc")) await fail("step 9 should show the concrete");
await page.screenshot({ path: out + "/production-f1-pour.png" });

// measurements off, then the lift
await page.click("text=Measurements");
await page.waitForTimeout(200);
if ((await state()).dims !== 0) await fail("Measurements off should clear the dimension lines");
await page.click("text=Measurements");
await page.click("[data-testid=steps] >> text=Lift at 25 MPa");
await page.waitForTimeout(1200);
const s12 = await state();
if (s12.step !== 11 || !s12.shown.includes("rig") || s12.shown.includes("sides") || s12.dims !== 3) await fail("step 12 should show the stripped block on its slings: " + JSON.stringify(s12));
if (!(await page.isDisabled("text=Next step →"))) await fail("Next is off on the last step");
await page.screenshot({ path: out + "/production-f1-lift.png" });

// the mould kit, the drawings, the concrete table
const kit = await text("[data-testid=kit]");
if (!/Shuttering magnets \+ adapters14/.test(kit) || !/2810 long × 350 high/.test(kit)) await fail("F1's kit should list 14 magnets and the 2810 side shutters");
for (const d of ["plan", "section", "side", "end", "bed"]) {
  const n = await page.evaluate(k => document.querySelector("[data-testid=drawing-" + k + "] svg").childElementCount, d);
  if (n < 5) await fail("the " + d + " drawing should be drawn (" + n + " shapes)");
}
if (!/Order for all 300 blocks ≈ 2\d\d m³/.test(await text("[data-testid=concrete]"))) await fail("the concrete table should total the order for 300 blocks");

// the bed planner: one 12 × 3.5 m bed on a 3-day cycle, then a longer bed
const kpis = await text("[data-testid=bed-kpis]");
if (!/^2lanes per bed35pours105working days≈ 17\.5weeks/.test(kpis)) await fail("the default bed plan: " + kpis);
await page.fill("[data-testid=bed-length]", "24");
const longer = await text("[data-testid=bed-plan]");
if (!/F122816/.test(longer)) await fail("a 24 m bed should take 16 F1 blocks a pour: " + longer);

// F2 from the address
await page.click("[data-testid=block-pick] >> text=F2");
await page.waitForFunction(() => window.xstrucMould.state().block === "F2");
await page.waitForTimeout(600);
const f2 = await state(), title = await text("[data-testid=production-title]"), meta2 = await text("[data-testid=production-meta]");
console.log("F2:", JSON.stringify({ ...f2, title, meta: meta2 }));
if (!/#f2$/.test(page.url()) || !/F2 footing — transformer/.test(title) || !/22 bars, 55\.33 kg/.test(meta2) || f2.bars !== 22) await fail("F2 should load with its cage");
await page.click("[data-testid=steps] >> text=Set the anchors and pins");
await page.waitForTimeout(700);
await page.screenshot({ path: out + "/production-f2-anchors.png", fullPage: true });

// a phone: the page fits its width
await page.setViewportSize({ width: 390, height: 800 });
await page.waitForTimeout(500);
const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
if (wide > 1) await fail("the page should not scroll sideways on a phone (" + wide + " px over)");
await page.screenshot({ path: out + "/production-phone.png", fullPage: true });

if (errors.length) await fail("console errors: " + errors.join(" | "));
await browser.close(); server.kill();
console.log("e2e production: OK (F1 cast step by step, hold point, pour, lift, kit, drawings, bed planner, F2, phone width)");
