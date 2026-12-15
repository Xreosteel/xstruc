// A drawing set (#46a): sheets sorted by their title blocks, views found with their own scales, section marks
// matched to their sections. On an invented three-sheet set (fixtures/make.py padset_pdf) and, when given
// privately, on a real job's set kept outside the repo (XSTRUC_PRIVATE_SET=<folder of PDFs>).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { linkSet, readLayout, readPdf, readPlan, viewSheet, type PdfJs, type Sheet } from "../src/index.ts";

const fixture = new URL("./fixtures/padset.pdf", import.meta.url);
const page = async (path: string | URL, n: number): Promise<Sheet> => readPdf(pdfjs as unknown as PdfJs, new Uint8Array(readFileSync(path)), { page: n, scale: 1 });

test("set: title blocks, views at their own scales, marks linked", async () => {
  const sheets = [];
  for (const n of [1, 2, 3]) sheets.push(readLayout(await page(fixture, n), "padset.pdf"));
  assert.deepEqual(sheets.map(s => [s.number, s.rev, s.title[s.title.length - 1], s.kind]), [
    ["X-100-S-001", "A", "PAD PLAN", "plan"],
    ["X-100-S-002", "A", "PAD SECTIONS AND DETAILS", "sections"],
    ["X-100-S-003", "A", "PIT PLAN, SECTION", "plan"]
  ]);
  const v = sheets.map(s => s.views.map(v => [v.kind, v.letter, v.ref, v.scale]));
  assert.deepEqual(v[0], [["plan", null, null, 50]]);
  assert.deepEqual(v[1], [["section", "A", "001", 50], ["section", "B", "001", 50], ["detail", "1", null, 20]]);
  // the pit plan's scale is written nowhere ("AS SHOWN"): the dimensions settle it; Section C says 1:20
  assert.deepEqual(v[2], [["plan", null, null, 50], ["section", "C", null, 20]]);
  assert.match(sheets[2].views[0].scaleFrom, /dimension figures agree/);
  assert.match(sheets[0].views[0].title, /EXAMPLE PAD REBAR PLAN/);
  const set = linkSet(sheets);
  assert.deepEqual(set.links.map(l => l.from.letter + "→" + (l.to ? l.to.sheet.slice(-3) + "/" + l.to.view : "missing")), ["A→002/V1", "B→002/V2", "1→002/V3", "E→missing", "D→missing", "C→003/V2"]);
  assert.match(set.links[3].text, /Section E on X-100-S-003 is drawn on sheet 004, which is not in the set/);
});

test("set: a view cut out at its scale reads as the plan did", async () => {
  const s = await page(fixture, 1), L = readLayout(s);
  const r = readPlan(viewSheet(s, L.views[0]));
  assert.match(r.steps[2].lines[0], /Slab 13,500 × 7,500/);
  assert.equal(r.steps[5].lines.filter(l => /N12 at 200, top and bottom/.test(l)).length, 2);
  // a section view comes out in drawing millimetres at 1:50: Section A spans the pad's 13.5 m
  const s2 = await page(fixture, 2), L2 = readLayout(s2), sec = viewSheet(s2, L2.views[0]);
  const w = sec.extents!.max[0] - sec.extents!.min[0];
  assert.ok(w > 13500 && w < 16500, "Section A at 1:50: " + w);
});

const privateSet = process.env.XSTRUC_PRIVATE_SET;
test("set: a real job's set (private)", { skip: !privateSet || !existsSync(privateSet) ? "XSTRUC_PRIVATE_SET not given" : false }, async () => {
  const files = readdirSync(privateSet!).filter(f => f.toLowerCase().endsWith(".pdf")).sort();
  const sheets = [];
  for (const f of files) sheets.push(readLayout(await page(privateSet! + "/" + f, 1), f));
  const set = linkSet(sheets);
  for (const l of set.lines) console.log("  " + l);
  assert.ok(sheets.every(s => s.number), "every sheet numbered");
  assert.ok(set.links.some(l => l.to), "some section marks matched");
});

test("set → elements: each plan read as what it draws (a pad with its sections, a pit), values by element", async () => {
  const { readSetElements } = await import("../src/index.ts");
  const pages = [];
  for (const n of [1, 2, 3]) pages.push({ file: "padset.pdf", page: n, sheet: await page(fixture, n) });
  const r = readSetElements(pages);
  assert.deepEqual(r.elements.map(e => [e.id, e.kind, e.name]), [["X-100-S-001/V1", "pad", "Pad"], ["X-100-S-003/V1", "pit", "Pit"]]);
  assert.deepEqual(r.elements[0].sections, ["Section A (X-100-S-002)", "Section B (X-100-S-002)"]);
  assert.match(r.elements[1].missing[0].note!, /on sheet 004, not in the set/);
  const built = readSetElements(pages, { "X-100-S-001/V1": { cover: 50, lap12: 500, outer: "along" } });
  assert.ok(built.elements[0].input && built.elements[0].engine!.bars > 600);
  assert.equal((built.elements[0].input as { name: string }).name, "Pad");
});
