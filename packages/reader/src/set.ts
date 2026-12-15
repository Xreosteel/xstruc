// A drawing set (#46a): each sheet's drawing number, title and kind, the views drawn on it (a plan, Section A,
// Detail 1 …), each at its own scale, and the section marks on the plans matched to the sections they cut. Rules,
// in the order a scheduler sorts a set: the title block first, then the views, the scale of each, then the marks.
//
// A sheet comes in at 1:1 (`readPdf(…, { scale: 1 })`: paper millimetres), because its views may be drawn at
// different scales (a plan at 1:50 and a drainage section at 1:20 on one sheet). `viewSheet` then gives one view
// in drawing millimetres at its own scale, ready for `readPlan` or a section reader.
import type { Entity, Pt, Sheet, Text } from "./sheet.ts";
import { boxOf, boxesOverlap, inBox, type Box } from "./geom.ts";

export type SheetKind = "plan" | "sections" | "setting-out" | "layout" | "schedule" | "other";
export type ViewKind = "plan" | "section" | "detail" | "elevation" | "other";

export interface View {
  id: string;
  /** The view's title as written ("SECTION", "WASHING PAD DRIVE THROUGH REBAR PLAN"), or the sheet's title for an untitled plan. */
  title: string;
  kind: ViewKind;
  /** The section or detail letter / number ("A", "1") and the sheet it refers to ("032": where it is cut), when drawn. */
  letter: string | null;
  ref: string | null;
  /** Drawing scale 1:n and where it came from. */
  scale: number;
  scaleFrom: string;
  /** How many dimension figures agree with that scale. */
  agree: number;
  /** The view's extent on the paper (mm). */
  box: Box;
  /** Ids of the entities drawn in it (texts included). */
  ids: string[];
}
export interface Mark { letter: string; ref: string | null; at: Pt; view: string | null; id: string }
export interface SetSheet {
  file: string;
  page: number;
  number: string | null;
  rev: string | null;
  /** The title block's title lines, most specific last ("MUD TRAP PLAN, SECTION"). */
  title: string[];
  kind: SheetKind;
  views: View[];
  marks: Mark[];
  lines: string[];
}
export interface Link { from: { sheet: string; letter: string }; to: { sheet: string; view: string } | null; text: string }
export interface SetReading { sheets: SetSheet[]; links: Link[]; lines: string[] }

const up = (s: string) => s.toUpperCase();
const TITLE_WORDS = /\b(DRAWN|CHECKED|APPROVED|APPROVAL|DRAWING (?:NO|NUMBER)|DWG\.? ?(?:NO|NUMBER)|REVISION|REV\.?|PAPER SIZE|SCALE|DESIGNED|PROJECT NO)\b/;
const VIEW_TITLE = /^(?:TYPICAL\s+|TYP\.?\s+)?(SECTION|DETAIL|ELEVATION|PLAN|VIEW)\b|\bPLAN\b(?:,\s*SECTIONS?)?$/;
const NUMBER = /^(?=.*\d)[A-Z0-9]{1,}(?:[-.][A-Z0-9]{1,}){2,}$/;
const STANDARD_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000];

const boxOfEntity = (e: Entity): Box | null => {
  if (e.kind === "text") return { x0: e.box[0][0], y0: e.box[0][1], x1: e.box[1][0], y1: e.box[1][1] };
  if (e.kind === "line") return boxOf([e.a, e.b]);
  if (e.kind === "pline" || e.kind === "leader") return e.pts.length ? boxOf(e.pts) : null;
  if (e.kind === "hatch") return e.loops.flat().length ? boxOf(e.loops.flat()) : null;
  if (e.kind === "circle" || e.kind === "arc") return { x0: e.c[0] - e.r, y0: e.c[1] - e.r, x1: e.c[0] + e.r, y1: e.c[1] + e.r };
  if (e.kind === "dim") return boxOf([e.p1, e.p2, e.at]);
  return null;
};
const grow = (b: Box, d: number): Box => ({ x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d });
const union = (a: Box, b: Box): Box => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
const xOverlap = (a: Box, b: Box, tol = 0) => a.x0 <= b.x1 + tol && b.x0 <= a.x1 + tol;

/** One sheet of a set, read at 1:1 (paper millimetres): its title block, views and marks. */
export function readLayout(sheet: Sheet, file = "sheet"): SetSheet {
  const lines: string[] = [];
  const page = sheet.paper?.page ?? 1;
  const ext = sheet.extents;
  const texts = sheet.entities.filter((e): e is Text => e.kind === "text");
  const W = sheet.paper?.size[0] ?? (ext ? ext.max[0] - ext.min[0] : 420), H = sheet.paper?.size[1] ?? (ext ? ext.max[1] - ext.min[1] : 297);

  // ---- 1 the title block: the drawing number under its label, the revision, the title lines
  const tb = texts.filter(t => TITLE_WORDS.test(up(t.text)));
  let number: string | null = null, rev: string | null = null, tbTop = -Infinity;
  const below = (label: Text, re: RegExp) => texts.filter(t => t !== label && re.test(up(t.text).trim()) && t.box[1][1] <= label.box[1][1] + 1 && label.box[0][1] - t.box[1][1] < 12 && xOverlap(boxOfEntity(t)!, boxOfEntity(label)!, 6))
    .sort((a, b) => b.box[1][1] - a.box[1][1])[0];
  const numLabel = texts.find(t => /\b(DRAWING (?:NO|NUMBER)|DWG\.? ?(?:NO|NUMBER))\b/.test(up(t.text)) && !/REFERENCE|REFER/.test(up(t.text)));
  if (numLabel) number = below(numLabel, NUMBER)?.text.trim() ?? null;
  if (!number) number = texts.filter(t => NUMBER.test(up(t.text).trim()) && t.h >= 2.5).sort((a, b) => b.h - a.h || a.p[1] - b.p[1])[0]?.text.trim() ?? null;
  const revLabel = texts.find(t => /^REV\.?$|^REVISION$/.test(up(t.text).trim()));
  if (revLabel) rev = below(revLabel, /^[A-Z0-9]{1,2}$/)?.text.trim() ?? null;
  const numText = number ? texts.find(t => t.text.trim() === number) : undefined;
  // the title block's words near the drawing number (a note "REFER TO DRAWING No …" elsewhere on the sheet is not one)
  const anchorY = numText ? numText.box[1][1] : Math.min(...tb.map(t => t.box[1][1]));
  for (const t of tb) if (!/REFER/.test(up(t.text)) && t.box[1][1] <= anchorY + 30) tbTop = Math.max(tbTop, t.box[1][1]);
  if (numText) tbTop = Math.max(tbTop, numText.box[1][1]);
  // the title block's top: the first long horizontal line above its words (its border), else just above them
  if (isFinite(tbTop)) {
    let border = tbTop + 4;
    for (const e of sheet.entities) if (e.kind === "line" && Math.abs(e.a[1] - e.b[1]) < 0.2 && Math.abs(e.a[0] - e.b[0]) > 0.3 * W && e.a[1] >= tbTop && e.a[1] - tbTop < 10) border = Math.min(border, e.a[1] + 0.5);
    tbTop = border;
  }
  const inTitleBlock = (b: Box) => isFinite(tbTop) && b.y1 <= tbTop + 0.5 && b.y0 < tbTop;
  const tbScaleText = texts.find(t => inTitleBlock(boxOfEntity(t)!) && /^1\s*:\s*\d{1,4}$/.test(t.text.trim()));
  const tbScale = tbScaleText ? +/1\s*:\s*(\d{1,4})/.exec(tbScaleText.text)![1] : 0;
  // the title: the biggest multi-line text in the title block near the number (project, area, sheet title)
  const tbTexts = texts.filter(t => inTitleBlock(boxOfEntity(t)!) && !TITLE_WORDS.test(up(t.text)) && t !== numText && /[A-Z]{3}/.test(up(t.text)));
  const maxH = Math.max(0, ...tbTexts.map(t => t.h));
  const titleText = tbTexts.filter(t => t.h >= 0.75 * maxH).sort((a, b) => b.text.split("\n").length - a.text.split("\n").length || b.h - a.h)[0];
  const title = titleText ? titleText.text.split("\n").map(s => s.trim()).filter(Boolean) : [];
  lines.push((number ?? "No drawing number found") + (rev ? " rev " + rev : "") + (title.length ? ": " + title[title.length - 1] : ""));

  // ---- 2 views: the drawing's lines grouped where they touch (a gap of 3 mm on paper), the border left out
  const geo: { e: Entity; b: Box }[] = [];
  for (const e of sheet.entities) {
    if (e.kind === "text") continue;
    const b = boxOfEntity(e);
    if (!b || inTitleBlock(b)) continue;
    // the sheet's border and frame: long lines at the paper's edges or on the title block's border
    const edge = b.x0 < 15 || b.y0 < 15 || b.x1 > W - 15 || b.y1 > H - 15 || Math.abs(b.y0 - tbTop) < 1.5 || Math.abs(b.y1 - tbTop) < 1.5;
    if ((b.x1 - b.x0 > 0.5 * W || b.y1 - b.y0 > 0.5 * H) && edge) continue;
    geo.push({ e, b });
  }
  const parent = geo.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const CELL = 10, GAP = 2, cells = new Map<string, number[]>();
  geo.forEach((g, i) => {
    const b = grow(g.b, GAP);
    for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) for (let cy = Math.floor(b.y0 / CELL); cy <= Math.floor(b.y1 / CELL); cy++) {
      const k = cx + "," + cy, list = cells.get(k);
      if (list) { for (const j of list) if (boxesOverlap(b, grow(geo[j].b, GAP))) { const a = find(i), c = find(j); if (a !== c) parent[a] = c; } list.push(i); }
      else cells.set(k, [i]);
    }
  });
  const groups = new Map<number, number[]>();
  geo.forEach((_, i) => { const r = find(i); const g = groups.get(r); if (g) g.push(i); else groups.set(r, [i]); });
  let clusters = [...groups.values()].map(ix => ({ ix, box: ix.map(i => geo[i].b).reduce(union) }))
    .filter(c => Math.max(c.box.x1 - c.box.x0, c.box.y1 - c.box.y0) >= 25)   // symbols, arrows, bubbles stay out
    .filter(c => (c.box.x1 - c.box.x0) * (c.box.y1 - c.box.y0) < 0.6 * W * H);   // frames round the drawing area
  // clusters inside another's box (a note's leader, a detail's pieces) join it
  clusters.sort((a, b) => (b.box.x1 - b.box.x0) * (b.box.y1 - b.box.y0) - (a.box.x1 - a.box.x0) * (a.box.y1 - a.box.y0));
  const merged: typeof clusters = [];
  for (const c of clusters) {
    const host = merged.find(m => inBox([c.box.x0, c.box.y0], m.box, 2) && inBox([c.box.x1, c.box.y1], m.box, 2));
    if (host) { host.ix.push(...c.ix); host.box = union(host.box, c.box); } else merged.push({ ...c });
  }
  clusters = merged;

  // ---- 3 view titles and the scale under each; the bubble beside a title gives its letter and the sheet it is cut on
  const used = new Set<Text>();
  const outside = (t: Text) => !inTitleBlock(boxOfEntity(t)!);
  const titles = texts.filter(t => outside(t) && t.h >= 2.8 && VIEW_TITLE.test(up(t.text).split("\n")[0].trim()));
  const bubbleNear = (t: Text) => {
    const b = boxOfEntity(t)!;
    const letter = texts.filter(x => x !== t && outside(x) && x.h >= 2.8 && /^[A-Z0-9]{1,2}$/.test(x.text.trim()) && x.box[0][0] > b.x1 - 1 && x.box[0][0] - b.x1 < 40 && Math.abs(x.p[1] - t.p[1]) < 4)
      .sort((p, q) => p.box[0][0] - q.box[0][0])[0];
    if (!letter) return null;
    return { letter, ref: refUnder(letter) };
  };
  const refUnder = (l: Text) => texts.find(x => x !== l && x.h < l.h && /^(?:\d{2,4}|-|[A-Z]?-?\d{2,4})$/.test(x.text.trim()) && l.box[0][1] - x.box[1][1] < 1.5 * l.h && x.box[1][1] <= l.box[0][1] + 0.6 * l.h && xOverlap(boxOfEntity(x)!, boxOfEntity(l)!, 2)) ?? null;
  const views: View[] = [];
  const taken = new Set<number>();
  // each title takes the drawing just above it (or around it); a drawing above two titles (two sections whose
  // hatching touches) is shared out: each piece goes to the nearest title below it
  const claims = new Map<number, Text[]>();
  const viewOf = (t: Text) => {
    const tbx = boxOfEntity(t)!;
    let best = -1, bestD = Infinity;
    clusters.forEach((c, i) => {
      if (!xOverlap(c.box, tbx, 25)) return;
      if (c.box.y1 < tbx.y1 + 10) return;   // a bubble or an underline beside the title, not a drawing above it
      const d = c.box.y0 >= tbx.y0 - 2 ? c.box.y0 - tbx.y1 : c.box.y1 >= tbx.y1 ? 0 : Infinity;   // above the title, or around it
      if (d >= -2 && d < 35 && d < bestD) { best = i; bestD = d; }
    });
    return best;
  };
  for (const t of titles) { const i = viewOf(t); if (i >= 0) claims.set(i, [...(claims.get(i) ?? []), t]); else lines.push("Title \"" + t.text.split("\n")[0] + "\" has no drawing above it; left out."); }
  const pieces: { t: Text; c: { ix: number[]; box: Box } }[] = [];
  for (const [i, ts] of claims) {
    taken.add(i);
    if (ts.length === 1) { pieces.push({ t: ts[0], c: clusters[i] }); continue; }
    const share = new Map<Text, number[]>(ts.map(t => [t, []]));
    for (const k of clusters[i].ix) {
      const b = geo[k].b, cy = (b.y0 + b.y1) / 2, cx = (b.x0 + b.x1) / 2;
      const below = ts.filter(t => t.box[1][1] <= cy + 1).sort((p, q) => q.box[1][1] - p.box[1][1]);
      const t = below[0] ?? ts.slice().sort((p, q) => Math.abs(p.box[0][1] - cy) + 0.01 * Math.abs(p.p[0] - cx) - Math.abs(q.box[0][1] - cy) - 0.01 * Math.abs(q.p[0] - cx))[0];
      share.get(t)!.push(k);
    }
    for (const [t, ix] of share) if (ix.length) pieces.push({ t, c: { ix, box: ix.map(k => geo[k].b).reduce(union) } });
  }
  for (const { t, c } of pieces) {
    const tbx = boxOfEntity(t)!;
    const head = up(t.text).split("\n")[0].trim();
    const bub = bubbleNear(t);
    const inTitle = /^(?:SECTION|DETAIL|ELEVATION)\s*[-–]?\s*([A-Z0-9]{1,2})\b/.exec(head);
    const scaleText = texts.find(x => x !== t && /1\s*:\s*\d{1,4}/.test(x.text) && x.box[1][1] <= tbx.y0 + 1 && tbx.y0 - x.box[1][1] < 8 && xOverlap(boxOfEntity(x)!, tbx, 30));
    const scaleInline = /1\s*:\s*(\d{1,4})/.exec(t.text);
    const written = scaleInline ? +scaleInline[1] : scaleText ? +/1\s*:\s*(\d{1,4})/.exec(scaleText.text)![1] : 0;
    used.add(t); if (bub) { used.add(bub.letter); if (bub.ref) used.add(bub.ref); }
    const kind: ViewKind = /^(?:TYPICAL\s+|TYP\.?\s+)?SECTION/.test(head) ? "section" : /^(?:TYPICAL\s+|TYP\.?\s+)?DETAIL/.test(head) ? "detail" : /^ELEVATION/.test(head) ? "elevation" : /PLAN/.test(head) ? "plan" : "other";
    views.push(makeView(t.text.split("\n")[0].trim(), kind, inTitle ? inTitle[1] : bub?.letter.text.trim() ?? null, bub?.ref && bub.ref.text.trim() !== "-" ? bub.ref.text.trim() : null, c, written));
  }
  // untitled drawings: on a sheet titled as a plan, the largest is the plan
  const sheetTitle = title[title.length - 1] ?? "";
  clusters.forEach((c, i) => {
    if (taken.has(i)) return;
    const area = (c.box.x1 - c.box.x0) * (c.box.y1 - c.box.y0);
    if (area < 0.02 * W * H) return;
    const isPlan = /PLAN/.test(up(sheetTitle)) && !views.some(v => v.kind === "plan");
    views.push(makeView(isPlan ? sheetTitle : "Untitled drawing", isPlan ? "plan" : "other", null, null, c, 0));
  });
  views.sort((a, b) => b.box.y1 - a.box.y1 || a.box.x0 - b.box.x0);
  views.forEach((v, i) => { v.id = "V" + (i + 1); });

  function makeView(t: string, kind: ViewKind, letter: string | null, ref: string | null, c: { ix: number[]; box: Box }, written: number): View {
    const ids = c.ix.map(i => geo[i].e.id);
    const near = grow(c.box, 6);
    const vt = texts.filter(x => outside(x) && boxesOverlap(boxOfEntity(x)!, near));
    ids.push(...vt.map(x => x.id));
    // the scale: as written under the title, checked by the dimensions; else the one the dimensions agree on
    const segs: [Pt, Pt][] = [];
    for (const i of c.ix) { const e = geo[i].e; if (e.kind === "line") segs.push([e.a, e.b]); else if (e.kind === "pline") for (let k = 1; k < e.pts.length; k++) segs.push([e.pts[k - 1], e.pts[k]]); }
    const agree = (n: number) => agreeing(vt, segs, n);
    let scale = written, from = written ? "written under its title (1:" + written + ")" : "", a = written ? agree(written) : 0;
    if (!scale) {
      const best = STANDARD_SCALES.map(n => ({ n, a: agree(n) })).sort((p, q) => q.a - p.a)[0];
      if (best && best.a >= 2) { scale = best.n; a = best.a; from = best.a + " dimension figures agree"; }
      else if (tbScale) { scale = tbScale; a = agree(tbScale); from = "the title block (1:" + tbScale + ")"; }
      else { scale = 1; from = "not found: type it in"; }
    }
    return { id: "", title: t, kind, letter, ref, scale, scaleFrom: from, agree: a, box: c.box, ids };
  }

  // ---- 4 section and detail marks on the drawings: a letter in a bubble with the sheet it is drawn on under it
  const marks: Mark[] = [];
  for (const l of texts) {
    if (used.has(l) || !outside(l) || l.h < 2.8 || !/^[A-Z0-9]{1,2}$/.test(l.text.trim())) continue;
    const ref = refUnder(l);
    if (!ref) continue;
    const at: Pt = [(l.box[0][0] + l.box[1][0]) / 2, (l.box[0][1] + l.box[1][1]) / 2];
    const v = views.find(v => inBox(at, grow(v.box, 30)));
    marks.push({ letter: l.text.trim(), ref: ref.text.trim() === "-" ? null : ref.text.trim(), at, view: v?.id ?? null, id: l.id });
  }
  const kind: SheetKind = /SETTING OUT|SET[- ]OUT/.test(up(title.join(" "))) ? "setting-out" : /\bLAYOUT\b/.test(up(sheetTitle)) ? "layout" : /SCHEDULE/.test(up(sheetTitle)) ? "schedule"
    : views.some(v => v.kind === "plan") ? "plan" : views.some(v => v.kind === "section" || v.kind === "detail") ? "sections" : "other";
  for (const v of views) lines.push(v.id + " " + v.kind + ": " + v.title + (v.letter ? " (" + v.letter + (v.ref ? ", cut on " + v.ref : "") + ")" : "") + " at 1:" + v.scale + ", " + v.scaleFrom);
  if (marks.length) lines.push("Marks: " + marks.map(m => m.letter + (m.ref ? " → " + m.ref : " → this sheet")).join(", "));
  return { file, page, number, rev, title, kind, views, marks, lines };
}

/** How many dimension figures in a view match a parallel line of that length at 1:n (paper millimetres). */
function agreeing(texts: Text[], segs: [Pt, Pt][], n: number): number {
  let c = 0;
  for (const t of texts) {
    if (!/^\d{2,6}$/.test(t.text.trim())) continue;
    const v = +t.text.trim(), r = (t.rot * Math.PI) / 180, ca = Math.cos(r), sa = Math.sin(r);
    const mid: Pt = [(t.box[0][0] + t.box[1][0]) / 2, (t.box[0][1] + t.box[1][1]) / 2];
    const hit = segs.some(([a, b]) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (L < 1e-6 || Math.abs((dx * sa - dy * ca) / L) > 0.02) return false;
      const off = Math.abs((mid[0] - a[0]) * (-dy / L) + (mid[1] - a[1]) * (dx / L));
      if (off > 3 * t.h) return false;
      const k = ((mid[0] - a[0]) * dx + (mid[1] - a[1]) * dy) / (L * L);
      if (k < -0.05 || k > 1.05) return false;
      // a dimension line may stop short of its arrowheads (drawn as separate fills): up to 2.5 mm on paper
      const short = v / n - L;
      return Math.abs(L * n - v) <= Math.max(2, 0.01 * v) || (v / n >= 12 && short > 0 && short <= 2.5);
    });
    if (hit) c++;
  }
  return c;
}

/** The sheets of a set, with the marks on each plan matched to the views they point to. */
export function linkSet(sheets: SetSheet[]): SetReading {
  const links: Link[] = [], lines: string[] = [];
  const short = (s: SetSheet) => s.number ?? s.file;
  const byRef = (ref: string) => sheets.filter(s => s.number && (s.number === ref || s.number.replace(/\D/g, "").endsWith(ref.replace(/\D/g, ""))));
  for (const s of sheets) {
    lines.push(short(s) + " · " + s.kind + (s.title.length ? " · " + s.title[s.title.length - 1] : "") + " · " + s.views.length + " view" + (s.views.length === 1 ? "" : "s"));
    for (const m of s.marks) {
      const targets = m.ref ? byRef(m.ref) : [s];
      let to: Link["to"] = null;
      for (const t of targets) { const v = t.views.find(v => v.letter === m.letter && v.kind !== "plan"); if (v) { to = { sheet: short(t), view: v.id }; break; } }
      const what = /^\d+$/.test(m.letter) ? "Detail " : "Section ";
      links.push({ from: { sheet: short(s), letter: m.letter }, to, text: what + m.letter + " on " + short(s) + (to ? " is drawn on " + to.sheet + " (" + to.view + ")" : m.ref ? " is drawn on sheet " + m.ref + ", which is not in the set" : ": no view " + m.letter + " on this sheet") });
    }
  }
  for (const l of links) lines.push(l.text);
  return { sheets, links, lines };
}

/** One view of a sheet read at 1:1, in drawing millimetres at the view's scale: what `readPlan` and the section readers take. */
export function viewSheet(sheet: Sheet, view: View): Sheet {
  const keep = new Set(view.ids), f = view.scale;
  const P = (p: Pt): Pt => [p[0] * f, p[1] * f];
  const entities: Entity[] = [];
  for (const e of sheet.entities) {
    if (!keep.has(e.id)) continue;
    if (e.kind === "line") entities.push({ ...e, a: P(e.a), b: P(e.b) });
    else if (e.kind === "pline" || e.kind === "leader") entities.push({ ...e, pts: e.pts.map(P) });
    else if (e.kind === "hatch") entities.push({ ...e, loops: e.loops.map(l => l.map(P)) });
    else if (e.kind === "text") entities.push({ ...e, p: P(e.p), h: e.h * f, box: [P(e.box[0]), P(e.box[1])] });
    else if (e.kind === "circle" || e.kind === "arc") entities.push({ ...e, c: P(e.c), r: e.r * f });
    else if (e.kind === "dim") entities.push({ ...e, p1: P(e.p1), p2: P(e.p2), at: P(e.at) });
  }
  const b = entities.length ? boxOf(entities.flatMap(e => (e.kind === "text" ? e.box : e.kind === "line" ? [e.a, e.b] : e.kind === "pline" || e.kind === "leader" ? e.pts : e.kind === "hatch" ? e.loops.flat() : []))) : null;
  return {
    ...sheet,
    units: { code: 0, name: "drawing millimetres at 1:" + f, factor: sheet.units.factor * f, inferred: view.scaleFrom.startsWith("not found") },
    paper: sheet.paper ? { ...sheet.paper, scale: f, from: view.scaleFrom, agree: view.agree, others: [] } : undefined,
    entities,
    extents: b ? { min: [b.x0, b.y0], max: [b.x1, b.y1] } : null,
    warnings: [...sheet.warnings.filter(w => !/scale/i.test(w)), "View " + view.id + " (" + view.title + ") at 1:" + f + ", " + view.scaleFrom + "."]
  };
}
