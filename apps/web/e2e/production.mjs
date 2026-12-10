// Browser test of the production plan page: run `pnpm --filter @xstruc/web build` first, then
// `node e2e/production.mjs [outDir]`. Starts `next start`, opens /production in headless Chromium (software WebGL) and
// checks the F1 block draws with its cage, the steps move (the hold point, the pour, the lift), the views change, the
// dimensions turn off, the drawings are drawn, the bed planner lays out XReo's 36 × 2.4 m bed and recalculates, the
// inspection and test plan, F2 loads from the address, a phone does not scroll sideways, no errors.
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
// painted pixels: not the viewport's background (a light gradient, so each pixel is compared with its row's first)
const painted = () => page.evaluate(() => {
  const c = document.querySelector("[data-testid=mould-viewer] canvas"), g = document.createElement("canvas");
  g.width = c.width; g.height = c.height; const x = g.getContext("2d"); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data, W = g.width; let n = 0, all = 0;
  for (let y = 0; y < g.height; y += 3) { const r = y * W * 4; for (let i = 3; i < W; i += 3) { const k = r + i * 4; all++; if (Math.abs(d[k] - d[r]) + Math.abs(d[k + 1] - d[r + 1]) + Math.abs(d[k + 2] - d[r + 2]) > 40) n++; } }
  return n / all;
});
const text = sel => page.textContent(sel);
const state = () => page.evaluate(() => window.xstrucMould.state());

// step 1 of F1: the bed and the release, the header's figures from the engine's cage
const s1 = await state(), meta = await text("[data-testid=production-meta]"), ink1 = await painted();
console.log("F1 step 1:", JSON.stringify({ ...s1, ink: +ink1.toFixed(3), meta }));
if (!/2650 × 900 × 350/.test(meta) || !/228 blocks/.test(meta) || !/64 bars, 80\.16 kg/.test(meta)) await fail("the header should give F1's block, quantity and cage: " + meta);
if (s1.bars !== 64 || s1.step !== 0 || s1.shown.includes("cage") || !s1.shown.includes("rel") || s1.labels !== 2 || s1.dims !== 2 || ink1 < 0.05) await fail("step 1 should show the bed and release only, with 2 labels and 2 measurements");
if (!/Step 01 of 12/i.test(await text("[data-testid=step-badge]"))) await fail("the badge should say step 01 of 12");
await page.screenshot({ path: out + "/production-f1-step1.png", fullPage: true });

// on to the cage lowered in, the hold point, the pour
for (let i = 0; i < 5; i++) await page.click("text=Next step →");
await page.waitForTimeout(900);
const s6 = await state();
if (s6.step !== 5 || !s6.shown.includes("cage") || !s6.shown.includes("sides") || !s6.shown.includes("ends")) await fail("step 6 should show the cage in the mould: " + JSON.stringify(s6));
await page.screenshot({ path: out + "/production-f1-cage.png" });
await page.click("[data-testid=steps] >> text=Pre-pour check");
if (!/Step 08 · Hold point/i.test(await text("[data-testid=step-badge]"))) await fail("step 8 is the hold point");
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
const card = await text("[data-testid=step-card]");
if (!/Pour and vibrate/.test(card) || !/Order 0\.87 m³ per block \(0\.825 m³ net/.test(card)) await fail("step 9 should give F1's concrete order: " + card.slice(0, 200));
if (!(await state()).shown.includes("conc")) await fail("step 9 should show the concrete");
await page.screenshot({ path: out + "/production-f1-pour.png" });

// dimensions off and on, the flat views, then the lift
await page.click("button:text-is('Dims')");
await page.waitForTimeout(200);
if ((await state()).dims !== 0) await fail("Dims off should clear the dimension lines");
await page.click("button:text-is('Dims')");
await page.click("[aria-label=View] >> text=Plan");
await page.waitForTimeout(500);
const planView = await state(), planInk = await painted();
if (planView.view !== "plan" || planView.dims < 1 || planInk < 0.05) await fail("the plan view should draw with its plan dimension (heights fold away): " + JSON.stringify(planView));
await page.screenshot({ path: out + "/production-f1-pour-plan.png" });
await page.click("[aria-label=View] >> text=Iso");
await page.click("[data-testid=steps] >> text=Lift at 25 MPa");
await page.waitForTimeout(1200);
const s12 = await state();
if (s12.step !== 11 || !s12.shown.includes("rig") || s12.shown.includes("sides") || s12.dims !== 3) await fail("step 12 should show the stripped block on its slings: " + JSON.stringify(s12));
if (!/Step 12 of 12/i.test(await text("[data-testid=step-badge]")) || !/Lift at 25 MPa[\s\S]*H$/.test((await text("[data-testid=step-card]")).trim())) await fail("step 12 is the lift, held for the cylinder result");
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

// the inspection and test plan: 12 steps, hold points at the pre-pour check and the lift
const itp = await page.evaluate(() => [...document.querySelectorAll("[data-testid=itp] tbody tr")].map(r => r.lastElementChild.textContent));
if (itp.length !== 12 || itp.map((p, i) => (p === "H" ? i + 1 : 0)).filter(Boolean).join(",") !== "8,12") await fail("the ITP should hold at steps 8 and 12: " + itp.join(""));

// the bed planner on XReo's 36 × 2.4 m bed: 11 F1 lengthways, 24 F2 and F3 turned across, 24 pours; then fewer moulds
// and a shorter bed
const kpis = await text("[data-testid=bed-kpis]");
console.log("bed:", kpis);
if (!/^F1 per pour11F2 per pour24F3 per pour24pours24working days72weeks at 6 days≈ 12\.0$/.test(kpis)) await fail("the 36 × 2.4 m bed plan: " + kpis);
const pours = await text("[data-testid=pours]");
if (!/1–2011 × F1/.test(pours) || !/218 × F1 \+ 6 × F2/.test(pours) || !/2410 × F2 \+ 8 × F3/.test(pours)) await fail("the pour schedule: " + pours);
const bedDrg = await page.evaluate(() => document.querySelector("[data-testid=drawing-bed] svg").textContent);
if (!/11 MOULDS @ 3202/.test(bedDrg) || !/F1: 1 × 11 = 11 PER POUR · LENGTHWAYS/.test(bedDrg)) await fail("the bed drawing should lay out the F1 pour: " + bedDrg.slice(0, 160));
await page.fill("[data-testid=moulds-F1]", "6");
if (!/^F1 per pour6/.test(await text("[data-testid=bed-kpis]"))) await fail("6 F1 moulds should cast 6 a pour");
await page.fill("[data-testid=moulds-F1]", "");
await page.fill("[data-testid=bed-length]", "24");
const longer = await text("[data-testid=bed-plan]");
if (!/F1228lengthways3102 × 13321 × 777/.test(longer)) await fail("a 24 m bed should take 7 F1 blocks a pour: " + longer);
await page.fill("[data-testid=bed-length]", "36");

// F2 from the address
await page.click("[data-testid=block-pick] >> text=F2");
await page.waitForFunction(() => window.xstrucMould.state().block === "F2");
await page.waitForTimeout(600);
const f2 = await state(), title = await text("[data-testid=production-title]"), meta2 = await text("[data-testid=production-meta]");
console.log("F2:", JSON.stringify({ ...f2, title, meta: meta2 }));
if (!/#f2$/.test(page.url()) || !/footing F2 — transformer/.test(title) || !/22 bars, 52\.80 kg/.test(meta2) || f2.bars !== 22) await fail("F2 should load with its cage");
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
console.log("e2e production: OK (F1 cast step by step, hold point, pour, plan view, lift, kit, drawings, ITP, 36 × 2.4 m bed plan, moulds, F2, phone width)");
