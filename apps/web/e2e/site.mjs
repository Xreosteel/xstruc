// Browser test of the 3D site designer (#47): run `pnpm --filter @xstruc/web build` first, then `node e2e/site.mjs
// [outDir]`. A project opens as a site; a pad is dragged from the palette onto it, a cage clicked in beside it; the
// cage is dragged to a new place and turned; the pad's length changed in its form rebuilds it; one schedule for the
// job; a reload keeps the places.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] || "e2e-out";
mkdirSync(out, { recursive: true });
const port = 3800 + Math.floor(Math.random() * 100), base = "http://127.0.0.1:" + port;
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
delete env.NEXT_PUBLIC_ACCOUNTS;
const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: new URL("..", import.meta.url).pathname, env, stdio: "ignore" });
const fail = async msg => { console.error("e2e site: FAIL\n  " + msg); server.kill(); process.exit(1); };
for (let i = 0; ; i++) { try { if ((await fetch(base + "/")).ok) break; } catch {} if (i > 60) await fail("next start did not come up"); await new Promise(r => setTimeout(r, 500)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
const errors = [];
page.on("console", m => { if (m.type() === "error" && !/favicon\.ico/.test(m.location().url)) errors.push(m.text()); });
page.on("pageerror", e => errors.push(e.message));
const items = () => page.evaluate(() => window.xstrucSite?.items() ?? []);

await page.goto(base + "/");
await page.fill("input[name=name]", "Yard works");
await page.click("text=Create project");
await page.click("text=Yard works");
await page.waitForURL(/\/job\/[^/]+$/);
await page.waitForSelector("[data-testid=site] canvas");
if (!/Drag an element from the left onto the site/.test(await page.textContent("[data-testid=properties]"))) await fail("an empty site should say how to start");

// drag the pad from the palette onto the site
const site = await page.locator("[data-testid=site]").boundingBox();
await page.dragAndDrop("[data-start=pad]", "[data-testid=site]", { targetPosition: { x: site.width / 2, y: site.height / 2 } });
await page.waitForFunction(() => (window.xstrucSite?.items() ?? []).length === 1, null, { timeout: 15000 }).catch(() => fail("the pad should land on the site"));
let stats = await page.textContent("[data-testid=selected-stats]");
if (!/^694 bars · 9 marks · 2,235 kg/.test(stats)) await fail("the dropped pad should be selected and built: " + stats);
// click a cage in: it goes beside the pad
await page.click("[data-testid=palette] [data-start='cage:F1']");
await page.waitForFunction(() => (window.xstrucSite?.items() ?? []).length === 2);
const [pad, cage] = await items();
if (!(cage.place.x > pad.place.x + 13000)) await fail("the cage should be set beside the pad: " + JSON.stringify([pad, cage]));
await page.evaluate(() => window.xstrucSite.frame());
await page.waitForTimeout(400);
await page.screenshot({ path: out + "/site-two.png" });

// drag the cage to a new place
const at = await page.evaluate(id => window.xstrucSite.screenOf(id), cage.id);
await page.mouse.move(at.x, at.y); await page.mouse.down();
await page.mouse.move(at.x - 60, at.y + 30, { steps: 6 }); await page.mouse.move(at.x - 120, at.y + 60, { steps: 6 }); await page.mouse.up();
await page.waitForTimeout(300);
const moved = (await items()).find(i => i.id === cage.id);
if (Math.hypot(moved.place.x - cage.place.x, moved.place.y - cage.place.y) < 500) await fail("dragging the cage should move it: " + JSON.stringify([cage.place, moved.place]));
if (moved.place.x % 100 || moved.place.y % 100) await fail("a move snaps to 100 mm: " + JSON.stringify(moved.place));
if (!/Footing F1/.test(await page.inputValue("[name=element-name]"))) await fail("the dragged cage should be selected");
await page.click("text=Turn 90°");
await page.waitForFunction(id => window.xstrucSite.items().find(i => i.id === id)?.place.rot === 90, cage.id).catch(() => fail("Turn 90° should turn the cage"));

// select the pad on the site and shorten it in its form
const pAt = await page.evaluate(id => window.xstrucSite.screenOf(id), pad.id);
await page.mouse.click(pAt.x, pAt.y);
await page.waitForFunction(() => /^Pad/.test(document.querySelector("[name=element-name]")?.value ?? ""));
await page.fill("[data-testid=element-form] input[name=length]", "12000");
await page.press("[data-testid=element-form] input[name=length]", "Enter");
await page.waitForFunction(() => !/694 bars/.test(document.querySelector("[data-testid=selected-stats]")?.textContent ?? ""));
stats = await page.textContent("[data-testid=selected-stats]");
console.log("pad at 12 m:", stats);
const sched = await page.textContent("[data-testid=job-schedule]");
if (!/Pad: \d+ marks/.test(sched) || !/Footing F1: 4 marks/.test(sched)) await fail("the job's schedule should list both elements: " + sched.slice(0, 300));
const jobKg = await page.textContent("[data-testid=job-kg]"), total = await page.textContent("[data-testid=site-total]");
console.log("job:", jobKg, "|", total);
await page.screenshot({ path: out + "/site-edited.png", fullPage: true });

// a reload keeps the places and the change
const before = await items();
await page.reload();
await page.waitForFunction(() => (window.xstrucSite?.items() ?? []).length === 2, null, { timeout: 15000 });
const after = await items();
if (JSON.stringify(after) !== JSON.stringify(before) || after.find(i => i.id === cage.id).place.rot !== 90) await fail("the places should be kept through a reload: " + JSON.stringify([before, after]));
if (errors.length) await fail("console errors: " + errors.join(" | "));
await browser.close(); server.kill();
console.log("e2e site: OK (pad dragged on, cage added beside, dragged and turned, pad edited in its form, job schedule, kept through a reload)");
