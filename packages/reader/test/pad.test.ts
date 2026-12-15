// A pad from its plan and sections (#46c): the cut concrete measured in each section (the biggest closed outline),
// read as its dimension figures, joined with the plan's size and mats. On the invented set (fixtures/padset.pdf) and,
// when given privately, on a real job's set kept outside the repo (XSTRUC_PRIVATE_SET=<folder of PDFs>).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { linkSet, readLayout, readPad, readPdf, readPlan, readProfile, viewSheet, type PdfJs, type Sheet } from "../src/index.ts";

const fixture = new URL("./fixtures/padset.pdf", import.meta.url);
const page = async (path: string | URL, n: number): Promise<Sheet> => readPdf(pdfjs as unknown as PdfJs, new Uint8Array(readFileSync(path)), { page: n, scale: 1 });

test("section: the cut concrete measured — thickened edges, kerbs, the fall, the drain", async () => {
  const s = await page(fixture, 2), L = readLayout(s);
  const A = readProfile(viewSheet(s, L.views[0]))!;
  assert.equal(A.length, 13500);
  assert.equal(A.thickness, 408);
  assert.ok(Math.abs(A.low.top - 296) <= 2, "the fall to " + A.low.top);
  assert.deepEqual(A.ends, [{ depth: 190, flat: 300, splay: 300 }, { depth: 190, flat: 300, splay: 300 }]);
  assert.deepEqual(A.kerbs.map(k => k && [k.width, k.height]), [[400, 150], [400, 150]]);
  const d = A.drain!;
  assert.ok(Math.abs(d.at - 6750) <= 10 && d.channel === 400 && Math.abs(d.rebate - 510) <= 10 && d.below === 200, JSON.stringify(d));
  assert.deepEqual(A.callouts, ["N12-300 (TYP.)", "2-N12 (TYP.)"]);
  // a drawing with no closed outline gives no profile
  const p1 = await page(fixture, 1);
  assert.equal(readProfile(viewSheet(p1, readLayout(p1).views[0])), null);
});

test("pad: plan + sections → the engine's pad, asking for cover, laps and the outer bars", async () => {
  const p = await page(fixture, 1), s = await page(fixture, 2), Lp = readLayout(p), Ls = readLayout(s);
  const plan = readPlan(viewSheet(p, Lp.views[0]));
  const sections = Ls.views.filter(v => v.kind === "section").map(v => ({ name: "Section " + v.letter, profile: readProfile(viewSheet(s, v))! }));
  const first = readPad(plan, sections);
  assert.equal(first.input, null);
  assert.deepEqual(first.missing.map(m => m.key), ["cover", "lap12", "outer"]);
  const r = readPad(plan, sections, { cover: 50, lap12: 500, outer: "along" });
  assert.ok(r.input, JSON.stringify(r.issues));
  const i = r.input!;
  assert.deepEqual([i.length, i.width, i.thickness, i.edge.flat, i.edge.splay], [13500, 7500, 408, 300, 300]);
  assert.deepEqual(i.bars, { mats: "N12-200 TOP & BOT", edge: "N12-300", thickening: "2-N12" });
  assert.ok(i.drain && i.fallTo !== null && i.kerbs.ends && i.kerbs.sides);
  assert.ok(r.engine && r.engine.bars > 600 && r.engine.errors.length === 0, JSON.stringify(r.engine));
});

const privateSet = process.env.XSTRUC_PRIVATE_SET;
test("pad: a real job's plan and sections (private)", { skip: !privateSet || !existsSync(privateSet) ? "XSTRUC_PRIVATE_SET not given" : false }, async () => {
  const files = readdirSync(privateSet!).filter(f => f.toLowerCase().endsWith(".pdf")).sort();
  const sheets: { s: Sheet; L: ReturnType<typeof readLayout> }[] = [];
  for (const f of files) { const s = await page(privateSet! + "/" + f, 1); sheets.push({ s, L: readLayout(s, f) }); }
  const set = linkSet(sheets.map(x => x.L));
  let read = 0;
  for (const P of sheets) for (const v of P.L.views.filter(v => v.kind === "plan")) {
    const marks = set.links.filter(l => l.from.sheet === (P.L.number ?? P.L.file) && l.to);
    const sections = marks.map(l => { const S = sheets.find(x => (x.L.number ?? x.L.file) === l.to!.sheet)!; const sv = S.L.views.find(w => w.id === l.to!.view)!; return { name: "Section " + l.from.letter, profile: readProfile(viewSheet(S.s, sv)) }; }).filter(x => x.profile && x.profile.ends.some(e => e.depth > 50));
    if (sections.length < 2) continue;
    const r = readPad(readPlan(viewSheet(P.s, v)), sections as never, { cover: 50, lap12: 500, outer: "along" });
    for (const l of r.lines) console.log("  " + l);
    assert.ok(r.input, JSON.stringify(r.issues));
    read++;
  }
  assert.ok(read >= 1, "a pad read from the set");
});
