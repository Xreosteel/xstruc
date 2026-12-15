// A pit from its plan (#46d, backlog #43h-iii): a mud trap seen from above is an outer outline (the base to its toes),
// the walls' inner faces on three sides, a ramp at the open end marked SLOPE n°, and internal walls drawn as pairs of
// lines across the inside. The plan gives the sizes on plan and the base bars; the walls' heights, the base's
// thickness and the wall bars are on the walls sheet (its sections), so they are asked for when that sheet is not in
// the set. Lines are the drawn black ones; sizes are read as the dimension figures drawn within 8 %.
import { PIT_CFG, type PitInput } from "@xstruc/engine";
import { buildModel } from "@xstruc/engine";
import type { Pt, Sheet, Text } from "./sheet.ts";
import type { Missing } from "./plan.ts";

export interface PitReading {
  input: PitInput | null;
  missing: Missing[];
  lines: string[];
  issues: { level: "error" | "check"; text: string }[];
  engine: { errors: string[]; warnings: string[]; bars: number; kg: number } | null;
}

/** True when a plan looks like a pit: a ramp marked SLOPE n° of 10° or more (the reader then tries `readPit`). */
export const looksLikePit = (view: Sheet) => view.entities.some(e => e.kind === "text" && +(/\bSLOPE\b\s*(\d{1,2})\s*°/.exec(e.text.toUpperCase())?.[1] ?? 0) >= 10);   // a ramp, not a pad's fall (SLOPE 1°)

export function readPit(view: Sheet, values: Record<string, number | string> = {}, opts: { name?: string; missingSheet?: string } = {}): PitReading {
  const lines: string[] = [], issues: PitReading["issues"] = [], missing: Missing[] = [];
  const texts = view.entities.filter((e): e is Text => e.kind === "text");
  const figures = texts.flatMap(t => t.text.split(/\s+/)).filter(w => /^\d{2,5}$/.test(w)).map(Number);
  const fig = (v: number) => { const f = figures.filter(g => Math.abs(g - v) <= Math.max(10, 0.08 * v)).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]; return f ?? Math.round(v / 5) * 5; };
  const fail = (t: string): PitReading => { issues.push({ level: "error", text: t }); return { input: null, missing, lines, issues, engine: null }; };
  // the drawn black lines, as segments
  type S = { a: Pt; b: Pt };
  const segs: S[] = [];
  for (const e of view.entities) {
    if ((e.rgb && e.rgb !== "#000000") || e.linetype !== "CONTINUOUS") continue;
    if (e.kind === "line") segs.push({ a: e.a, b: e.b });
    else if (e.kind === "pline") for (let i = 1; i < e.pts.length; i++) segs.push({ a: e.pts[i - 1], b: e.pts[i] });
  }
  const len = (s: S) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const horiz = segs.filter(s => Math.abs(s.b[1] - s.a[1]) < 2 && len(s) > 500), vert = segs.filter(s => Math.abs(s.b[0] - s.a[0]) < 2 && len(s) > 500);
  if (!horiz.length || !vert.length) return fail("No outline of straight walls on this plan.");
  const maxL = Math.max(...segs.map(len));
  const big = segs.filter(s => len(s) > 0.25 * maxL);
  const X0 = Math.min(...big.flatMap(s => [s.a[0], s.b[0]])), X1 = Math.max(...big.flatMap(s => [s.a[0], s.b[0]]));
  const Y0 = Math.min(...big.flatMap(s => [s.a[1], s.b[1]])), Y1 = Math.max(...big.flatMap(s => [s.a[1], s.b[1]]));
  const slope = texts.find(t => /\bSLOPE\b\s*(\d{1,2})\s*°/.test(t.text.toUpperCase()));
  if (!slope) return fail("No SLOPE marking: the ramp end is not known.");
  const deg = +/SLOPE\s*(\d{1,2})/.exec(slope.text.toUpperCase())![1];
  const sc: Pt = [(slope.box[0][0] + slope.box[1][0]) / 2, (slope.box[0][1] + slope.box[1][1]) / 2];
  // the ramp's end: the outline side nearest the SLOPE marking; the pit's own frame runs from the closed end to it
  const dists = [sc[1] - Y0, Y1 - sc[1], sc[0] - X0, X1 - sc[0]];   // to bottom, top, left, right
  const end = dists.indexOf(Math.min(...dists));
  const along = end < 2;   // the pit runs up or down the sheet
  // in the pit's frame: u across (0 … width), v along (0 at the closed end … length at the ramp end)
  const W = along ? X1 - X0 : Y1 - Y0, Lp = along ? Y1 - Y0 : X1 - X0;
  const toFrame = (p: Pt): Pt => (end === 1 ? [p[0] - X0, p[1] - Y0] : end === 0 ? [X1 - p[0], Y1 - p[1]] : end === 3 ? [Y1 - p[1], p[0] - X0] : [p[1] - Y0, X1 - p[0]]);
  const fs = segs.map(s => ({ a: toFrame(s.a), b: toFrame(s.b) }));
  const across = fs.filter(s => Math.abs(s.b[1] - s.a[1]) < 2 && Math.abs(s.b[0] - s.a[0]) > 0.5 * W);   // lines across the pit
  const alongL = fs.filter(s => Math.abs(s.b[0] - s.a[0]) < 2 && Math.abs(s.b[1] - s.a[1]) > 0.4 * Lp);   // lines along it
  // the side walls' inner faces: the long lines along the pit nearest each side, inside the outline
  const sidesIn = alongL.map(s => s.a[0]).filter(u => u > 50 && u < W - 50);
  const uL = Math.min(...sidesIn.filter(u => u < W / 2)), uR = Math.max(...sidesIn.filter(u => u > W / 2));
  if (!isFinite(uL) || !isFinite(uR)) return fail("The side walls' inner faces were not found.");
  const span = (s: { a: Pt; b: Pt }) => [Math.min(s.a[0], s.b[0]), Math.max(s.a[0], s.b[0])];
  const inner = across.filter(s => { const [a, b] = span(s); return Math.abs(a - uL) < 30 && Math.abs(b - uR) < 30; }).map(s => s.a[1]).sort((a, b) => a - b);
  const full = across.filter(s => { const [a, b] = span(s); return a < 30 && b > W - 30; }).map(s => s.a[1]).filter(v => v > 50 && v < Lp - 50).sort((a, b) => a - b);
  if (inner.length < 2) return fail("The end walls' inner faces were not found.");
  const vClosed = inner[0], vTop = inner[inner.length - 1];   // the closed end's inner face, the ramp's top inside the walls
  const toe = full.filter(v => v > vClosed && v < vTop).pop();   // the ramp's toe: a line across the whole pit
  if (toe === undefined) return fail("The ramp's toe (a line across the pit, below the SLOPE marking) was not found.");
  // internal walls: pairs of lines from wall to wall, 100–400 apart, between the closed end and the ramp
  const mids = inner.filter(v => v > vClosed + 50 && v < toe - 50);
  const internal: { at: number; thickness: number }[] = [];
  for (let i = 0; i + 1 < mids.length; i++) { const t = mids[i + 1] - mids[i]; if (t >= 100 && t <= 400) { internal.push({ at: fig(mids[i] - vClosed), thickness: fig(t) }); i++; } }
  // the walls: inner face to the outline is the wall and its toe; "200 250" written at a corner splits them (outer first)
  const side = Math.round(((uL - 0) + (W - uR)) / 2), endWall = Math.round(vClosed);
  const pair = texts.map(t => /^(\d{2,3})\s+(\d{2,3})$/.exec(t.text.trim())).filter((m): m is RegExpExecArray => !!m).map(m => [+m[1], +m[2]]).find(([p, q]) => Math.abs(p + q - side) <= 15);
  let toeW = 0, wall = 0;
  if (pair) {
    // left to right on the sheet: at the left side the outer one (the toe) comes first; the smaller is the toe when unsure
    const t = texts.find(x => x.text.trim() === pair.join(" "))!;
    const leftSide = t.box[0][0] < (X0 + X1) / 2;
    [toeW, wall] = leftSide ? [pair[0], pair[1]] : [pair[1], pair[0]];
  }
  const fmt = (n: number) => Math.round(n).toLocaleString("en-AU");
  lines.push("Pit " + fmt(fig(W)) + " wide toe to toe, " + fmt(fig(Lp)) + " long; ramp at the " + ["bottom", "top", "left", "right"][end] + " of the sheet, " + deg + "°");
  lines.push("Side walls with their toes " + fmt(fig(side)) + (pair ? " (" + toeW + " toe + " + wall + " wall, as dimensioned)" : "") + "; end wall " + fmt(fig(endWall)));
  lines.push("Ramp " + fmt(fig(vTop - toe)) + " on plan from its toe " + fmt(fig(toe)) + " from the closed end, landing " + fmt(fig(Lp - vTop)));
  lines.push(internal.length ? "Internal wall" + (internal.length > 1 ? "s" : "") + ": " + internal.map(w => w.thickness + " thick, " + w.at + " clear of the end wall").join("; ") : "No internal walls");
  const callouts = texts.map(t => t.text.replace(/\n/g, " ").replace(/--/g, "-").trim()).filter(t => /^\d*-?[NR]\d{1,2}-\d{2,4}\b/.test(t));
  const base = callouts.find(c => /TOP\s*&\s*BOT|T\s*&\s*B/i.test(c)) ?? callouts[0] ?? null;
  lines.push("Base bars: " + (base ?? "not called up"));
  // asked: what the walls sheet gives
  const away = opts.missingSheet ? "on " + opts.missingSheet + ", not in the set" : "not on the plan";
  const num = (k: string) => (values[k] !== undefined && values[k] !== "" && Number.isFinite(+values[k]) ? +values[k] : null);
  const txt = (k: string) => (typeof values[k] === "string" && (values[k] as string).trim() ? (values[k] as string).trim() : null);
  const want: [string, string, string, "n" | "t"][] = [
    ["height", "Wall height (top of base to top of wall)", "mm", "n"], ["base", "Base thickness", "mm", "n"], ["underWall", "Base depth under the walls", "mm", "n"],
    ...(!pair ? [["wall", "Wall thickness", "mm", "n"] as [string, string, string, "n"]] : []),
    ...(internal.length ? [["internalHeight", "Internal wall height", "mm", "n"] as [string, string, string, "n"]] : []),
    ["walls", "Wall bars (e.g. N16-200 EW EF)", "", "t"], ...(internal.length ? [["internalBars", "Internal wall bars", "", "t"] as [string, string, string, "t"]] : []),
    ["head", "Wall-head U-bars (e.g. N12-300)", "", "t"], ["thickening", "Bars in the base under the walls (e.g. 2-N12)", "", "t"],
    ["cover", "Cover", "mm", "n"]
  ];
  // a lap for each bar size called up so far (the plan's and the typed ones)
  const sizes = [...new Set([base, txt("walls"), txt("internalBars"), txt("head"), txt("thickening")].map(c => /[NR](\d{1,2})/.exec(c ?? "")?.[1]).filter((d): d is string => !!d))].sort((a, b) => +b - +a);
  for (const d of sizes) want.push(["lap" + d, "Lap length, N" + d, "mm", "n"]);
  for (const [k, label, unit, kind] of want) if ((kind === "n" ? num(k) : txt(k)) === null) missing.push({ key: k, label, unit, note: k === "cover" || k.startsWith("lap") ? "not on the plan" : away });
  const outer = values.outer === "across" || values.outer === "along" ? (values.outer as "across" | "along") : null;
  if (!outer) missing.push({ key: "outer", label: "Base outer bars run", unit: "", options: ["across", "along"] });
  if (!base) issues.push({ level: "error", text: "No base callout on the plan." });
  if (missing.length || !base) return { input: null, missing, lines, issues, engine: null };
  const laps: Record<string, number> = Object.fromEntries(sizes.map(d => [d, num("lap" + d)!]));
  const input: PitInput = {
    ...PIT_CFG, name: opts.name || "Pit from drawings", width: fig(W), length: fig(Lp), toe: pair ? toeW : 0, wall: pair ? wall : num("wall")!,
    base: num("base")!, underWall: num("underWall")!, height: num("height")!,
    ramp: { length: fig(vTop - toe), slope: deg, landing: fig(Lp - vTop) },
    internal: internal.map(w => ({ at: w.at, thickness: w.thickness, height: num("internalHeight")! })),
    cover: num("cover")!, laps, outer: outer!,
    bars: { base, walls: txt("walls")!, internal: txt("internalBars") ?? txt("walls")!, head: txt("head")!, thickening: txt("thickening")! }
  };
  issues.push({ level: "check", text: "Taken as the engine's standard, not drawn: the wall verticals' 400 leg into the base, the head U-bars' legs, the end walls' U-bars lapping the side walls, 6 m stock." });
  const M = buildModel(input);
  const engine = { errors: M.errors, warnings: M.warnings, bars: M.bars.length, kg: Math.round(M.kg) };
  for (const e of M.errors) issues.push({ level: "error", text: "Engine: " + e });
  lines.push("Built: " + engine.bars + " bars, " + engine.kg.toLocaleString("en-AU") + " kg");
  return { input: M.errors.length ? null : input, missing, lines, issues, engine };
}
