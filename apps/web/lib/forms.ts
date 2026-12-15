// The inputs of each kind of element as a form (#47): a field is a path into the element's inputs, a label in placing
// drawing words, and how it is typed. Groups that may be absent (a pad's drain, its kerbs) have a switch that puts the
// example's values back. Everything else stays reachable as text on the element's own screen.
import { CAGE_CFG, DEFAULT_CFG, PAD_CFG, PANEL_CFG, PIT_CFG } from "@xstruc/engine";
import type { Kind } from "@/lib/local-jobs";

export type Field =
  | { kind: "num"; path: string; label: string; unit?: string; blank?: boolean }
  | { kind: "text"; path: string; label: string; hint?: string }
  | { kind: "area"; path: string; label: string; hint?: string }
  | { kind: "list"; path: string; label: string; unit?: string; hint?: string }
  | { kind: "select"; path: string; label: string; options: { value: string; label: string }[] }
  | { kind: "bool"; path: string; label: string }
  | { kind: "group"; path: string; label: string; fallback: unknown };
export interface Section { title: string; fields: Field[] }

const n = (path: string, label: string, unit = "mm", blank = false): Field => ({ kind: "num", path, label, unit, blank });
const t = (path: string, label: string, hint?: string): Field => ({ kind: "text", path, label, hint });
const pick = (path: string, label: string, ...o: [string, string][]): Field => ({ kind: "select", path, label, options: o.map(([value, label]) => ({ value, label })) });
const b = (path: string, label: string): Field => ({ kind: "bool", path, label });

export const FORMS: Record<Kind, Section[]> = {
  floor: [
    { title: "Grids", fields: [{ kind: "list", path: "gridX", label: "Grid lines across (1, 2, 3 …)", unit: "mm", hint: "from grid 1, commas between" }, { kind: "list", path: "gridY", label: "Grid lines up (A, B, C …)", unit: "mm", hint: "from grid A" }, n("overhang", "Slab edge past the outer grids")] },
    { title: "Slab", fields: [n("thickness", "Thickness"), n("cover", "Cover"), n("fc", "Concrete f'c", "MPa"), n("lap", "Lap")] },
    { title: "Bars", fields: [{ kind: "area", path: "callouts", label: "Mats, one per line", hint: "e.g. N16-200 A E-W" }] },
    { title: "Features", fields: Object.keys(DEFAULT_CFG.features as object).map(k => b("features." + k, ({ beams: "Beams", columns: "Columns", drop: "Set-downs", step: "Step", balcony: "Balconies", openings: "Openings", extras: "Extra bars", edges: "Edge bars", stair: "Stair" } as Record<string, string>)[k] ?? k)) }
  ],
  panel: [
    { title: "Panel", fields: [n("W", "Width"), n("H", "Height"), n("T", "Thickness"), n("cover", "Cover"), n("fc", "Concrete f'c", "MPa"), n("fcLift", "Strength at lifting", "MPa"), n("lap", "Lap"), pick("castFace", "Face on the bed", ["FF", "Far face (FF)"], ["NF", "Near face (NF)"])] },
    { title: "Faces", fields: [pick("faces.NF.kind", "Near face", ["bar", "Bars"], ["mesh", "Mesh"]), { kind: "area", path: "faces.NF.callouts", label: "Near face reinforcement" }, pick("faces.FF.kind", "Far face", ["bar", "Bars"], ["mesh", "Mesh"]), { kind: "area", path: "faces.FF.callouts", label: "Far face reinforcement" }] },
    { title: "Details", fields: [b("features.perimeter", "Edge bars round the panel"), b("features.trims", "Trimmers at openings")] }
  ],
  pit: [
    { title: "Base and walls", fields: [n("width", "Width, toe to toe"), n("length", "Length, toe to toe"), n("toe", "Toe past the walls"), n("base", "Base thickness"), n("underWall", "Base under the walls"), n("wall", "Wall thickness"), n("height", "Wall height above the base")] },
    { title: "Ramp", fields: [{ kind: "group", path: "ramp", label: "A ramp at the open end", fallback: PIT_CFG.ramp }, n("ramp.length", "Ramp length on plan"), n("ramp.slope", "Slope", "°"), n("ramp.landing", "Landing at the top")] },
    { title: "Internal wall", fields: [n("internal.0.at", "Clear of the end wall"), n("internal.0.thickness", "Thickness"), n("internal.0.height", "Height")] },
    { title: "Bars", fields: [t("bars.base", "Base"), pick("outer", "Base outer bars run", ["across", "Across"], ["along", "Along"]), t("bars.walls", "Walls"), t("bars.internal", "Internal wall"), t("bars.head", "Wall-head U-bars"), t("bars.thickening", "Under the walls"), n("cover", "Cover"), n("laps.16", "Lap N16"), n("laps.12", "Lap N12"), n("stock", "Stock length")] }
  ],
  pad: [
    { title: "Slab", fields: [n("length", "Length"), n("width", "Width"), n("thickness", "Thickness at the edges"), n("fallTo", "Thickness at the drain (fall)", "mm", true), n("cover", "Cover")] },
    { title: "Thickened edges", fields: [n("edge.depth", "Below the soffit"), n("edge.flat", "Flat bottom"), n("edge.splay", "Splay")] },
    { title: "Kerbs", fields: [{ kind: "group", path: "kerbs.ends", label: "Bumpers on the ends", fallback: PAD_CFG.kerbs.ends }, n("kerbs.ends.width", "End bumper width"), n("kerbs.ends.height", "End bumper height"), b("kerbs.ends.round", "Rounded"), b("kerbs.ends.into", "Edge bars up into it"),
      { kind: "group", path: "kerbs.sides", label: "Upstands on the sides", fallback: PAD_CFG.kerbs.sides }, n("kerbs.sides.width", "Side upstand width"), n("kerbs.sides.height", "Side upstand height"), b("kerbs.sides.into", "Edge bars up into it")] },
    { title: "Drain", fields: [{ kind: "group", path: "drain", label: "A drain across the pad", fallback: PAD_CFG.drain }, n("drain.at", "Centre from the end"), n("drain.rebate", "Grating rebate width"), n("drain.channel", "Channel width"), n("drain.depth", "Channel depth"), n("drain.base", "Trench base"), n("drain.below", "Trench below the soffit")] },
    { title: "Bars", fields: [t("bars.mats", "Mats", "e.g. N12-200 TOP & BOT"), pick("outer", "Outer bars run", ["along", "Along"], ["across", "Across"]), t("bars.edge", "Edge bars"), t("bars.thickening", "In the thickening"), n("topLeg", "Edge bars' top leg"), n("upturn.along", "Bottom bars' upturn, along"), n("upturn.across", "Bottom bars' upturn, across"), n("laps.12", "Lap N12"), n("stock", "Stock length")] }
  ],
  cage: [
    { title: "Block", fields: [n("length", "Length"), n("width", "Width"), n("depth", "Depth"), n("cover", "Cover")] },
    { title: "Bars", fields: [t("bottom", "Bottom bars", "e.g. 5N12"), t("top", "Top bars"), t("cog", "Cogs (mm or standard)"), n("midTop", "Middle top bar from the side", "mm", true)] },
    { title: "Ligs and ties", fields: [t("ligs", "Ligs", "e.g. N12-150"), n("tailDb", "Hook tails", "bar diameters"), pick("ties", "Single-leg ties", ["outer", "On bars 2 and n−1"], ["middle", "On the middle bars"], ["none", "None"]), n("ligFirst", "First lig set from the end", "mm", true)] }
  ]
};
export const KIND_EXAMPLE: Record<Kind, unknown> = { floor: DEFAULT_CFG, panel: PANEL_CFG, pit: PIT_CFG, pad: PAD_CFG, cage: CAGE_CFG };

/** The value at a path ("ramp.length", "internal.0.at"); undefined when a step is missing. */
export function getAt(o: unknown, path: string): unknown {
  let v: unknown = o;
  for (const k of path.split(".")) { if (v == null || typeof v !== "object") return undefined; v = (v as Record<string, unknown>)[k]; }
  return v;
}
/** A copy with the value at a path replaced (missing steps made as objects, or arrays for a number key). */
export function setAt<T>(o: T, path: string, value: unknown): T {
  const keys = path.split(".");
  const go = (cur: unknown, i: number): unknown => {
    const k = keys[i], isIdx = /^\d+$/.test(k);
    const base: Record<string, unknown> | unknown[] = Array.isArray(cur) ? [...cur] : cur && typeof cur === "object" ? { ...(cur as object) } : isIdx ? [] : {};
    (base as Record<string, unknown>)[k] = i === keys.length - 1 ? value : go((cur as Record<string, unknown> | undefined)?.[k], i + 1);
    return base;
  };
  return go(o, 0) as T;
}
/** A field is shown when its group (if it is in one) is switched on. */
export function shown(inputs: unknown, fields: Field[], f: Field): boolean {
  const g = fields.find(x => x.kind === "group" && x !== f && f.path.startsWith(x.path + "."));
  return !g || getAt(inputs, g.path) != null;
}
