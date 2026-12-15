// A pad on ground from its plan and sections (#46c): the plan gives the pad's size and its mats; the sections cut
// through it give the slab, the thickened edges, the kerbs and the drain (`readProfile`), and their callouts the edge
// and thickening bars. What neither says (cover, laps, which mats are outermost) is asked, never guessed.
import type { PadInput } from "@xstruc/engine";
import { buildModel } from "@xstruc/engine";
import type { Missing, PlanReading } from "./plan.ts";
import type { Profile } from "./section.ts";

export interface PadReading {
  input: PadInput | null;
  missing: Missing[];
  lines: string[];
  issues: { level: "error" | "check"; text: string }[];
  engine: { errors: string[]; warnings: string[]; bars: number; kg: number } | null;
}
export interface PadSection { name: string; profile: Profile }

/** The bars a plan's callout gives for the mats ("N12-200 TOP & BOT"), and the slab's size from the plan's reading. */
const planFacts = (plan: PlanReading) => {
  const slab = plan.found.find(f => f.kind === "slab" && f.box);
  const size = slab?.box ? [Math.round(slab.box.x1 - slab.box.x0), Math.round(slab.box.y1 - slab.box.y0)] : null;
  const callouts = [...new Set(plan.found.filter(f => f.kind === "callout" || f.kind === "extent").map(f => f.label.replace(/^Extent of /, "").replace(/\s*(→.*|\(.*\))$/, "").replace(/\s+/g, " ").trim()))];
  return { size, callouts };
};

export function readPad(plan: PlanReading, sections: PadSection[], values: Record<string, number | string> = {}): PadReading {
  const lines: string[] = [], issues: PadReading["issues"] = [], missing: Missing[] = [];
  const { size, callouts } = planFacts(plan);
  if (!size) { issues.push({ level: "error", text: "The plan's outline was not found, so the pad's size is not known." }); return { input: null, missing, lines, issues, engine: null }; }
  const [L, W] = size;
  lines.push("Plan: pad " + L.toLocaleString("en-AU") + " × " + W.toLocaleString("en-AU") + (callouts.length ? "; " + callouts.join(", ") : ""));
  // which section runs along the pad (its length matches the plan's length) and which across
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(50, 0.02 * b);
  const along = sections.find(s => near(s.profile.length, L)), across = sections.find(s => s !== along && near(s.profile.length, W));
  for (const s of sections) lines.push(s.name + ": " + s.profile.lines.join("; "));
  if (!along && !across) { issues.push({ level: "error", text: "No section matches the plan's length or width; the edges, kerbs and drain cannot be read." }); return { input: null, missing, lines, issues, engine: null }; }
  if (!along) issues.push({ level: "check", text: "No section along the pad (" + L + " long): the ends are taken as the sides are drawn." });
  if (!across) issues.push({ level: "check", text: "No section across the pad (" + W + " wide): the sides are taken as the ends are drawn." });
  const A = (along ?? across)!.profile, B = (across ?? along)!.profile;
  // the edges: as drawn at the ends of the section along the pad; the sides from the one across
  const e0 = A.ends[0], e1 = A.ends[1];
  if (e0.depth !== e1.depth || e0.flat !== e1.flat || e0.splay !== e1.splay) issues.push({ level: "check", text: "The two ends of " + (along ?? across)!.name + " measure differently (" + [e0, e1].map(e => e.depth + " / " + e.flat + " / " + e.splay).join(" and ") + "); the first is used." });
  if (B.ends[0].depth !== e0.depth) issues.push({ level: "check", text: "The sides are thickened " + B.ends[0].depth + " and the ends " + e0.depth + "; the pad takes one thickening, " + e0.depth + "." });
  const kerb = (p: Profile, j: number) => (p.kerbs[j] ? { ...p.kerbs[j]!, into: p.barsInKerb[j] } : null);
  const drain = A.drain;
  if (B.drain) issues.push({ level: "check", text: "A drain runs along the pad in " + (across ?? along)!.name + "; only a drain across the pad is built." });
  // bars: the mats from the plan; in the sections, the bar at another spacing is the edge bar, a counted one the thickening
  const mats = callouts.find(c => /TOP\s*&\s*BOT|T\s*&\s*B|EF|EW/.test(c.toUpperCase())) ?? callouts[0] ?? null;
  const matSp = mats ? /-(\d{2,4})/.exec(mats)?.[1] : undefined;
  const all = [...A.callouts, ...B.callouts].map(c => c.replace(/\(TYP\.?\)|TYP\.?/gi, "").trim());
  const edge = all.find(c => /^[NR]\d{1,2}-\d{2,4}$/.test(c) && /-(\d+)/.exec(c)![1] !== matSp) ?? null;
  const thick = all.find(c => /^\d+-?[NR]\d{1,2}$/.test(c)) ?? null;
  if (!mats) issues.push({ level: "error", text: "No mat callout on the plan." });
  if (!edge) issues.push({ level: "check", text: "No edge-bar callout in the sections (a bar at a spacing other than the mats')." });
  if (!thick) issues.push({ level: "check", text: "No callout for bars in the thickening (e.g. 2-N12)." });
  lines.push("Bars: mats " + (mats ?? "?") + "; edge bars " + (edge ?? "none") + "; in the thickening " + (thick ?? "none"));
  // asked: what the drawings do not give
  const num = (k: string) => (values[k] !== undefined && values[k] !== "" && Number.isFinite(+values[k]) ? +values[k] : null);
  const cover = num("cover"), outer = values.outer === "along" || values.outer === "across" ? (values.outer as "along" | "across") : null;
  const size12 = (c: string | null) => (c ? /[NR](\d{1,2})/.exec(c)?.[1] : undefined);
  const lapSizes = [...new Set([mats, thick].map(size12).filter((d): d is string => !!d))].sort((a, b) => +b - +a);
  if (cover === null) missing.push({ key: "cover", label: "Cover", unit: "mm", note: "not on these sheets (the general notes sheet may give it)" });
  for (const d of lapSizes) if (num("lap" + d) === null) missing.push({ key: "lap" + d, label: "Lap length, N" + d, unit: "mm" });
  if (!outer) missing.push({ key: "outer", label: "Outer bars run", unit: "", options: ["along", "across"], note: "which mat is outermost, top and bottom" });
  if (missing.length || issues.some(i => i.level === "error") || !mats) return { input: null, missing, lines, issues, engine: null };
  const laps: Record<string, number> = Object.fromEntries(lapSizes.map(d => [d, num("lap" + d)!]));
  const input: PadInput = {
    kind: "pad", name: "Pad from drawings", mark: "P", length: L, width: W, thickness: A.thickness,
    fallTo: drain ? A.low.top : null,
    edge: { depth: e0.depth, flat: e0.flat, splay: e0.splay },
    kerbs: { ends: along ? kerb(A, 0) : null, sides: across ? kerb(B, 0) : null },
    drain: drain ? { at: drain.at, channel: drain.channel, depth: drain.depth, rebate: drain.rebate, rebateDepth: drain.rebateDepth, base: drain.base, splay: drain.splay, below: drain.below } : null,
    cover: cover!, outer: outer!,
    bars: { mats: mats!, edge: edge ?? "N12-300", thickening: thick ?? "2-N12" },
    topLeg: num("topLeg") ?? 300,
    upturn: { along: num("upturnAlong") ?? 0, across: num("upturnAcross") ?? 0 },
    laps, stock: num("stock") ?? 6000
  };
  if (!edge || !thick) issues.push({ level: "check", text: "Bars not called up in the sections are taken as " + (!edge ? "N12-300 edge bars" : "") + (!edge && !thick ? " and " : "") + (!thick ? "2-N12 in the thickening" : "") + "; check." });
  issues.push({ level: "check", text: "Not dimensioned on the sections, taken as typed or as standard: the edge bars' top leg " + input.topLeg + ", the bottom bars' end upturns " + (input.upturn.along || input.upturn.across ? input.upturn.along + " / " + input.upturn.across : "none") + ", " + input.stock + " stock lengths." });
  const M = buildModel(input);
  const engine = { errors: M.errors, warnings: M.warnings, bars: M.bars.length, kg: Math.round(M.kg) };
  if (M.errors.length) for (const e of M.errors) issues.push({ level: "error", text: "Engine: " + e });
  lines.push("Built: " + engine.bars + " bars, " + engine.kg.toLocaleString("en-AU") + " kg");
  return { input: M.errors.length ? null : input, missing, lines, issues, engine };
}
