// A pit from its plan (#46d): the outline to the toes, the walls' inner faces, the ramp's toe line and SLOPE marking,
// internal walls as pairs of lines; what the walls sheet gives is asked. On the invented set's third sheet and, when
// given privately, on a real job's set (XSTRUC_PRIVATE_SET=<folder of PDFs>).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { looksLikePit, readLayout, readPdf, readPit, viewSheet, type PdfJs, type Sheet } from "../src/index.ts";

const fixture = new URL("./fixtures/padset.pdf", import.meta.url);
const page = async (path: string | URL, n: number): Promise<Sheet> => readPdf(pdfjs as unknown as PdfJs, new Uint8Array(readFileSync(path)), { page: n, scale: 1 });
const typed = { height: 2600, base: 250, underWall: 400, internalHeight: 2000, walls: "N16-200 EW EF", internalBars: "N16-200 EW EF", head: "N12-300", thickening: "2-N12", cover: 50, lap16: 650, lap12: 500, outer: "across" };

test("pit: the plan read on plan, the walls sheet's values asked", async () => {
  const s = await page(fixture, 3), v = viewSheet(s, readLayout(s).views.find(v => v.kind === "plan")!);
  assert.ok(looksLikePit(v));
  const r = readPit(v, {}, { missingSheet: "sheet 004" });
  assert.equal(r.input, null);
  assert.deepEqual(r.missing.map(m => m.key), ["height", "base", "underWall", "internalHeight", "walls", "internalBars", "head", "thickening", "cover", "lap16", "outer"]);
  assert.match(r.missing[0].note!, /on sheet 004, not in the set/);
  assert.match(r.lines.join("\n"), /8,000 wide toe to toe, 9,525 long; ramp at the top of the sheet, 45°/);
  assert.match(r.lines.join("\n"), /200 toe \+ 250 wall/);
  const b = readPit(v, typed);
  assert.ok(b.input, JSON.stringify(b.issues));
  const i = b.input!;
  assert.deepEqual([i.width, i.length, i.toe, i.wall, i.ramp!.length, i.ramp!.slope, i.ramp!.landing], [8000, 9525, 200, 250, 2600, 45, 450]);
  assert.deepEqual(i.internal, [{ at: 1500, thickness: 200, height: 2000 }]);
  assert.deepEqual(i.laps, { "16": 650, "12": 500 });
  assert.equal(i.bars.base, "N16-200 TOP & BOT");
  assert.ok(b.engine && b.engine.bars > 500 && !b.engine.errors.length, JSON.stringify(b.engine));
  // a pad's plan is not a pit
  const p = await page(fixture, 1);
  assert.equal(looksLikePit(viewSheet(p, readLayout(p).views[0])), false);
});

const privateSet = process.env.XSTRUC_PRIVATE_SET;
test("pit: a real job's plan (private)", { skip: !privateSet || !existsSync(privateSet) ? "XSTRUC_PRIVATE_SET not given" : false }, async () => {
  let read = 0;
  for (const f of readdirSync(privateSet!).filter(f => f.toLowerCase().endsWith(".pdf")).sort()) {
    const s = await page(privateSet! + "/" + f, 1), L = readLayout(s, f);
    if (L.kind !== "plan") continue;   // an overall layout shows the pit too, but is not its plan
    for (const pv of L.views.filter(v => v.kind === "plan")) {
      const v = viewSheet(s, pv);
      if (!looksLikePit(v)) continue;
      const r = readPit(v, typed);
      for (const l of r.lines) console.log("  " + l);
      assert.ok(r.input, JSON.stringify(r.issues));
      read++;
    }
  }
  assert.ok(read >= 1);
});
