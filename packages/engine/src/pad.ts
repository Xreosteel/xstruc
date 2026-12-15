// A pad (#46b): a slab on ground, such as a wash pad, with thickened edges all round, kerbs on its edges (a rounded
// bumper or a square upstand), a top falling to a drain across it, and a drain trench under it. Coordinates are
// millimetres: x along the pad (0 … length), y across it (0 … width), z up from the slab's soffit (the thickening
// goes below 0). Every size and bar is an input. The example is a real job's wash pad (13.5 × 7.5 m, 408 at the
// edges falling to 295 at a centre drain, edges thickened 192 more over 300 flat + 300 splay, 400 bumpers at the
// ends, 150 upstands along the sides), N12-200 top and bottom, N12-300 edge bars, 2-N12 in the thickening.
//
// Bars, as the job's section sheet draws them:
// - Four mats, 2 each face. The bottom mats run to the end faces at cover and turn up there (`upturn`). The top
//   mats follow the fall. Top bars running across the drain stop at the channel.
// - Edge bars round the perimeter, each one bent to the thickening at cover: a leg along under the top mats (`topLeg`),
//   down parallel to the splay, along the bottom, then up the outer face, into the kerb where the kerb takes it.
// - The thickening bars run along each edge in the edge bars' two bottom corners.
// Not yet modelled: the bars round the drain (its detail). The model says so.
import { KGM } from "./constants.ts";
import { bendGeom, classify, cutLength } from "./bending.ts";
import { parseCallout } from "./grammar.ts";
import { stockPieces, type Solid } from "./pit.ts";

type P2 = [number, number];
type P3 = [number, number, number];

export interface Kerb { width: number; height: number; round: boolean; /** the edge bars go up into it */ into: boolean }
export interface PadInput {
  kind: "pad";
  name: string;
  /** The mark prefix: WP → WP01, WP02 … */
  mark: string;
  length: number;
  width: number;
  /** The slab at its edges, soffit to top. */
  thickness: number;
  /** The top falls straight from the kerbs to the drain's edges, to this thickness there; null: a flat top. */
  fallTo: number | null;
  /** The thickened edge, all round: how far below the soffit, its flat bottom and the splay back up to the soffit. */
  edge: { depth: number; flat: number; splay: number };
  /** Kerbs on the end faces (x = 0 and length, between the side kerbs) and on the side faces (y = 0 and width, full length). */
  kerbs: { ends: Kerb | null; sides: Kerb | null };
  /** A drain across the pad (along y) centred at x = at: the channel, the grating's rebate, and the trench under the slab. */
  drain: { at: number; channel: number; depth: number; rebate: number; rebateDepth: number; base: number; splay: number; below: number } | null;
  cover: number;
  /** Which way the outer bars of both faces run: along the pad (x) or across it (y). */
  outer: "along" | "across";
  /** The bars, as the drawings write them. */
  bars: { mats: string; edge: string; thickening: string };
  /** The edge bars' leg along the top of the slab. */
  topLeg: number;
  /** The bottom bars' upturns at the end faces: on bars along the pad, on bars across it (0: none). */
  upturn: { along: number; across: number };
  laps: Record<string, number>;
  stock: number;
}

export const PAD_CFG: PadInput = {
  kind: "pad", name: "Wash pad", mark: "WP", length: 13500, width: 7500, thickness: 408, fallTo: 295,
  edge: { depth: 192, flat: 300, splay: 300 },
  kerbs: { ends: { width: 400, height: 150, round: true, into: false }, sides: { width: 150, height: 150, round: false, into: true } },
  drain: { at: 6750, channel: 400, depth: 194, rebate: 510, rebateDepth: 65, base: 675, splay: 200, below: 200 },
  cover: 50, outer: "along",
  bars: { mats: "N12-200 TOP & BOT", edge: "N12-300", thickening: "2-N12" },
  topLeg: 300, upturn: { along: 300, across: 250 }, laps: { "12": 500 }, stock: 6000
};

export const PAD_LAYERS = [
  { id: "E", name: "Edge bars", short: "Edge bars", css: "#c084fc" },
  { id: "K", name: "Thickening bars", short: "Thickening", css: "#f0c050" },
  { id: "A", name: "Bottom outer (B1)", short: "A · B1", css: "#e5534b" },
  { id: "B", name: "Bottom inner (B2)", short: "B · B2", css: "#f0883e" },
  { id: "C", name: "Top inner (T2)", short: "C · T2", css: "#3fb950" },
  { id: "D", name: "Top outer (T1)", short: "D · T1", css: "#4f8fe8" }
];
const ORDER = PAD_LAYERS.map(l => l.id);
const r1 = (v: number) => Math.round(v * 10) / 10;

export function buildPad(input: Partial<PadInput>) {
  const cfg: PadInput = { ...PAD_CFG, ...input } as PadInput;
  const errors: string[] = [], warnings: string[] = [];
  const L = +cfg.length, W = +cfg.width, T = +cfg.thickness, c = +cfg.cover;
  const pos = (v: unknown) => Number.isFinite(+(v as number)) && +(v as number) > 0;
  for (const [k, v] of Object.entries({ length: L, width: W, thickness: T, cover: c, stock: cfg.stock })) if (!pos(v)) errors.push("Pad " + k + ": a positive number is needed.");
  const E = cfg.edge, D = cfg.drain, ke = cfg.kerbs?.ends ?? null, ks = cfg.kerbs?.sides ?? null;
  if (E && (!pos(E.depth) || !pos(E.flat) || E.splay < 0)) errors.push("Pad edge thickening: depth and flat width are needed.");
  if (E && 2 * (E.flat + E.splay) >= Math.min(L, W)) errors.push("Pad: the thickened edges meet in the middle.");
  const fallTo = cfg.fallTo != null && D ? +cfg.fallTo : T;
  if (D) {
    const half = D.rebate / 2, kw = ke?.width ?? 0;
    if (!(D.at - half > kw + 300 && D.at + half < L - kw - 300)) errors.push("Pad drain at " + D.at + ": it has to sit between the end kerbs with room each side.");
    if (!(fallTo - D.depth + D.below > 2 * c + 50)) errors.push("Pad drain: a " + D.depth + " deep channel leaves too little concrete under it (" + (fallTo - D.depth + D.below) + ").");
    if (D.channel > D.rebate) errors.push("Pad drain: the channel is wider than the grating's rebate.");
  }
  if (!(fallTo > 2 * c + 50)) errors.push("Pad: " + fallTo + " at the drain is too thin.");
  const bar = (what: string, text: string) => {
    const p = parseCallout(String(text || ""), { scheme: "TB" });
    if (p.error || p.kind !== "bar" || !p.size || !p.type || !KGM[p.type + p.size]) { errors.push("Pad " + what + " \"" + text + "\": not a bar callout."); return null; }
    return { type: p.type as string, d: p.size as number, sp: p.spacing ?? 0, n: p.count ?? 0, text: String(text) };
  };
  const bm = bar("mats", cfg.bars.mats), be = bar("edge bars", cfg.bars.edge), bk = bar("thickening bars", cfg.bars.thickening);
  if (bm && !bm.sp) errors.push("Pad mats \"" + cfg.bars.mats + "\": give the spacing.");
  if (be && !be.sp) errors.push("Pad edge bars \"" + cfg.bars.edge + "\": give the spacing.");
  if (bk && !bk.n) errors.push("Pad thickening bars \"" + cfg.bars.thickening + "\": give the number of bars (e.g. 2-N12).");
  const lapOf = (d: number) => +(cfg.laps?.[String(d)] ?? 0);
  for (const b of [bm, bk]) if (b && !(lapOf(b.d) > 0)) errors.push("Pad: no lap given for " + b.type + b.d + ".");
  if (errors.length || !bm || !be || !bk) return result([], [], []);

  // ---- the top surface: level T at the kerbs, falling straight to fallTo at the drain's rebate edges
  const kwE = ke?.width ?? 0;
  const xa = kwE, xd0 = D ? D.at - D.rebate / 2 : L / 2, xd1 = D ? D.at + D.rebate / 2 : L / 2, xb = L - kwE;
  const top = (x: number) => (!D ? T : x <= xa ? T : x >= xb ? T : x <= xd0 ? T + ((fallTo - T) * (x - xa)) / (xd0 - xa) : x >= xd1 ? T + ((fallTo - T) * (xb - x)) / (xb - xd1) : fallTo);

  // ---- concrete: the slab along x (its profile pushed across y), side thickenings, kerbs
  const solids: Solid[] = [];
  const ed = E ? E.depth : 0, ef = E ? E.flat : 0, es = E ? E.splay : 0;
  {
    const bottom: P2[] = [[0, -ed], [ef, -ed], [ef + es, 0]];
    if (D) { const h = D.base / 2; bottom.push([D.at - h - D.splay, 0], [D.at - h, -D.below], [D.at + h, -D.below], [D.at + h + D.splay, 0]); }
    bottom.push([L - ef - es, 0], [L - ef, -ed], [L, -ed]);
    const upper: P2[] = [[L, T], [xb, T]];
    if (D) {
      const hr = D.rebate / 2, hc = D.channel / 2, zr = fallTo - D.rebateDepth, zc = fallTo - D.depth;
      upper.push([xd1, fallTo], [D.at + hr, zr], [D.at + hc, zr], [D.at + hc, zc], [D.at - hc, zc], [D.at - hc, zr], [D.at - hr, zr], [xd0, fallTo]);
    }
    upper.push([xa, T], [0, T]);
    solids.push({ kind: "slab", axis: "y", outline: [...bottom, ...upper].map(([x, z]) => [r1(x), r1(z)] as P2), holes: [], z0: 0, z1: W });
    if (E) for (const s of [1, -1]) {
      // the thickening along a side, as a section in y–z pushed along x (it overlaps the end thickenings at the corners)
      const o: P2[] = s > 0 ? [[0, -ed], [ef, -ed], [ef + es, 0], [0, 0]] : [[W, -ed], [W, 0], [W - ef - es, 0], [W - ef, -ed]];
      solids.push({ kind: "edge thickening", axis: "x", outline: o.map(([u, v]) => [u, v] as P2), holes: [], z0: 0, z1: L });
    }
    if (ks) for (const y0 of [0, W - ks.width]) {
      // a side kerb stands on the falling top: its foot follows the slab, its top stays level
      const xs = [0, xa, xd0, xd1, xb, L].filter((v, i, a) => i === 0 || v > a[i - 1]);
      const foot: P2[] = xs.map(x => [x, top(x)]);
      solids.push({ kind: "side kerb", axis: "y", outline: [...foot, [L, T + ks.height], [0, T + ks.height]].map(([x, z]) => [r1(x), r1(z)] as P2), holes: [], z0: y0, z1: y0 + ks.width });
    }
    if (ke) for (const end of [0, 1]) {
      const y0 = ks ? ks.width : 0, y1 = W - y0, x0 = end ? L - ke.width : 0, x1 = x0 + ke.width, h = ke.height;
      const rr = ke.round ? Math.min(h, ke.width / 2) * 0.7 : 0, prof: P2[] = [[x0, T]];
      if (rr) {
        for (let i = 0; i <= 6; i++) { const a = Math.PI - (i * Math.PI) / 12; prof.push([x0 + rr + rr * Math.cos(a), T + h - rr + rr * Math.sin(a)]); }
        for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 - (i * Math.PI) / 12; prof.push([x1 - rr + rr * Math.cos(a), T + h - rr + rr * Math.sin(a)]); }
      } else prof.push([x0, T + h], [x1, T + h]);
      prof.push([x1, T]);
      solids.push({ kind: "bumper", axis: "y", outline: prof.map(([x, z]) => [r1(x), r1(z)] as P2), holes: [], z0: y0, z1: y1 });
    }
  }

  // ---- bars
  const bars: any[] = [], runs: any[] = [];
  const addRun = (r: Record<string, unknown>): any => { const run = { id: "R" + runs.length, bars: [] as unknown[], ...r }; runs.push(run); return run; };
  const addBar = (run: any, pts: P3[], shape: string, note: string, lap = 0) => {
    const size = run.size as number, type = run.type as string;
    for (const piece of lap ? stockPieces(pts, +cfg.stock, lap) : [pts]) {
      if (piece.length < 2) continue;
      // a lapped piece of a bar cogged both ends keeps the cog it has
      const sh = piece.length === 2 ? "straight" : shape === "cogged both ends" && piece.length === 3 ? "cogged one end" : shape;
      const b: any = { id: bars.length, layer: run.layer, run, size, type, shape: sh, pts: piece.map(p => p.map(r1)), setout: note, note };
      b.geom = bendGeom(type, size, "main");
      b.len = Math.ceil(cutLength(b.pts, b.geom, 0) / 5) * 5;
      b.kg = (b.len / 1000) * (KGM[type + size] || 0);
      const cl = classify(b, b.geom);
      b.code = cl.code; b.shapeName = cl.name; b.dims = cl.dims; b.dimStr = cl.dimStr; b.flags = cl.flags;
      if (b.len > +cfg.stock + 0.5) warnings.push("Pad: a " + run.label + " bar is " + b.len + " long, over the " + cfg.stock + " stock length.");
      bars.push(b); run.bars.push(b);
    }
  };
  const evenly = (a: number, b: number, sp: number): number[] => {
    if (b - a < 1) return [a];
    const n = Math.max(1, Math.ceil((b - a) / sp - 1e-9));
    return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  };
  const d = bm.d, rb = d / 2, lap = lapOf(d), alongOut = cfg.outer !== "across";
  // layer heights: A and D outermost; bars along the pad are A / D when they are outermost
  const zA = c + rb, zB = c + d + rb;
  const zTop = (x: number, outer: boolean) => top(x) - c - rb - (outer ? 0 : d);
  const ys = evenly(c + rb, W - c - rb, bm.sp), xsAll = evenly(c + rb, L - c - rb, bm.sp);
  const inChannel = (x: number) => !!D && Math.abs(x - D.at) < D.rebate / 2 + c + rb;
  const xs = xsAll.filter(x => !inChannel(x));
  // bottom mats
  for (const [layer, along] of [["A", alongOut], ["B", !alongOut]] as const) {
    const z = layer === "A" ? zA : zB, up = along ? cfg.upturn.along : cfg.upturn.across;
    const run = addRun({ layer, size: d, type: bm.type, sp: bm.sp, label: bm.type + d + "-" + bm.sp + " B" + (layer === "A" ? 1 : 2), callout: bm.type + d + "-" + bm.sp + " bottom, " + (along ? "along" : "across") + " the pad" + (up ? ", " + up + " upturns at the ends" : ""), tagPos: along ? [L / 2, W / 2, z] : [L / 4, W / 2, z] });
    const zUp = Math.min(z + up, T - c - rb);
    if (along) for (const y of ys) addBar(run, [...(up ? [[c + rb, y, zUp] as P3] : []), [c + rb, y, z], [L - c - rb, y, z], ...(up ? [[L - c - rb, y, zUp] as P3] : [])], up ? "cogged both ends" : "straight", "bottom, along, " + Math.round(y) + " from the side", lap);
    else for (const x of xsAll) addBar(run, [...(up ? [[x, c + rb, zUp] as P3] : []), [x, c + rb, z], [x, W - c - rb, z], ...(up ? [[x, W - c - rb, zUp] as P3] : [])], up ? "cogged both ends" : "straight", "bottom, across, " + Math.round(x) + " from the end", lap);
  }
  // top mats: following the fall; bars along the pad stop at the drain's channel
  for (const [layer, along] of [["C", !alongOut], ["D", alongOut]] as const) {
    const outer = layer === "D";
    const run = addRun({ layer, size: d, type: bm.type, sp: bm.sp, label: bm.type + d + "-" + bm.sp + " T" + (outer ? 1 : 2), callout: bm.type + d + "-" + bm.sp + " top, " + (along ? "along" : "across") + " the pad, following the fall", tagPos: along ? [L / 4, W / 2, T] : [L * 0.75, W / 2, T] });
    if (along) for (const y of ys) {
      const parts: [number, number][] = D ? [[c + rb, D.at - D.rebate / 2 - c - rb], [D.at + D.rebate / 2 + c + rb, L - c - rb]] : [[c + rb, L - c - rb]];
      for (const [x0, x1] of parts) {
        // straight from end to end down the fall (under the bumper it sits a few mm deeper than the level top asks)
        addBar(run, [[x0, y, zTop(x0, outer)], [x1, y, zTop(x1, outer)]], "straight", "top, along, " + Math.round(y) + " from the side", lap);
      }
    } else for (const x of xs) addBar(run, [[x, c + rb, zTop(x, outer)], [x, W - c - rb, zTop(x, outer)]], "straight", "top, across, " + Math.round(x) + " from the end", lap);
  }
  // edge bars and thickening bars, side by side: in each edge's own frame (u in from the outer face, z up)
  if (E) {
    const de = be.d, re = de / 2;
    const runE = addRun({ layer: "E", size: de, type: be.type, sp: be.sp, label: be.text + " edge bars", callout: be.text + " edge bars round the thickened edges", tagPos: [L / 2, 0, -ed] });
    const runK = addRun({ layer: "K", size: bk.d, type: bk.type, sp: 0, label: bk.text + " each edge", callout: bk.text + " in the thickening, each edge", tagPos: [0, W / 2, -ed] });
    const zb = -ed + c + re, u0 = c + re;
    // the splay offset into the concrete by cover: from (flat, −depth) to (flat + splay, 0)
    const sl = Math.hypot(es, ed), nU = -ed / sl, nZ = es / sl, off = c + re;
    const A0: P2 = [ef + nU * off, -ed + nZ * off], A1: P2 = [ef + es + nU * off, nZ * off];
    const onSplay = (z: number): number => (es < 1 ? ef - off : A0[0] + ((A1[0] - A0[0]) * (z - A0[1])) / (A1[1] - A0[1]));
    const uBotCorner = (z: number) => onSplay(z) - re - bk.d / 2;
    const sides = [
      // one shape along each edge: on the sides the top falls, so the top leg sits under the mats at the lowest point
      { name: "south side", at: (s: number, u: number, z: number): P3 => [s, u, z], len: L, kerb: ks, tp: Math.min(T, fallTo) },
      { name: "north side", at: (s: number, u: number, z: number): P3 => [s, W - u, z], len: L, kerb: ks, tp: Math.min(T, fallTo) },
      { name: "west end", at: (s: number, u: number, z: number): P3 => [u, s, z], len: W, kerb: ke, tp: T },
      { name: "east end", at: (s: number, u: number, z: number): P3 => [L - u, s, z], len: W, kerb: ke, tp: T }
    ];
    for (const sd of sides) {
      for (const s of evenly(c + re, sd.len - c - re, be.sp)) {
        const tp = sd.tp, zt = tp - c - 2 * d - re;   // the top leg just under the top mats
        const zUp = sd.kerb && sd.kerb.into ? T + sd.kerb.height - c - re : T - c - re;
        const uTop = onSplay(zt), uBot = onSplay(zb);
        const pts: P3[] = [sd.at(s, uTop + cfg.topLeg, zt), sd.at(s, uTop, zt), sd.at(s, uBot, zb), sd.at(s, u0, zb), sd.at(s, u0, zUp)];
        addBar(runE, pts, "edge bar", "edge bar, " + sd.name + ", " + Math.round(s) + " along");
      }
      // the thickening bars in the edge bars' two bottom corners, the full length of the edge, lapped
      const zk = zb + re + bk.d / 2, us = [u0 + re + bk.d / 2, uBotCorner(zk)].slice(0, Math.max(1, bk.n));
      for (const u of us) addBar(runK, [sd.at(c, u, zk), sd.at(sd.len - c, u, zk)], "straight", "thickening bar, " + sd.name, lapOf(bk.d));
    }
  }
  warnings.push("Pad: " + (D ? "the bars round the drain (its detail) are not modelled yet; the bottom mats pass under the channel and the top bars along the pad stop at it. " : "") + "The thickening bars sit in the edge bars' two bottom corners; cover " + c + ", laps and the bottom bars' upturns are inputs: check them against the drawings' notes.");
  warnings.push("Pad: the outer bars run " + (alongOut ? "along" : "across") + " the pad (top and bottom); the drawings do not say which way is outermost.");
  return result(bars, runs, solids);

  function result(bs: any[], rs: any[], ss: Solid[]) {
    const groups = new Map<string, any[]>();
    for (const b of bs) { const k = b.type + b.size + "|" + b.code + "|" + b.len + "|" + b.dimStr; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(b); }
    const two = (i: number) => (i < 10 ? "0" : "") + i;
    const marks = [...groups.values()].sort((P, Q) => ORDER.indexOf(P[0].layer) - ORDER.indexOf(Q[0].layer) || Q[0].size - P[0].size || Q[0].len - P[0].len).map((list, i) => {
      const m = cfg.mark + two(i + 1);
      list.forEach(b => { b.mark = m; });
      return { mark: m, type: list[0].type, size: list[0].size, shape: list[0].shape, code: list[0].code, shapeName: list[0].shapeName, dims: list[0].dims, dimStr: list[0].dimStr, flags: list[0].flags, pin: list[0].geom.dp, len: list[0].len, qty: list.length, layer: list[0].layer, kg: list.reduce((s, b) => s + b.kg, 0) };
    });
    rs.forEach(r => { r.marks = [...new Set(r.bars.map((b: any) => b.mark))]; r.n = r.bars.length; });
    const kg = bs.reduce((s, b) => s + b.kg, 0);
    const SL = { x0: 0, y0: 0, x1: L || 0, y1: W || 0 };
    const LBY = Object.fromEntries(PAD_LAYERS.map((l, i) => [l.id, { ...l, idx: i }]));
    return {
      kind: "pad" as const, cfg, name: cfg.name, errors, warnings, bars: bs, runs: rs, marks, sched: bs, kg, kgBars: kg, kgMesh: 0, meshPieces: [], wires: [], chairs: [],
      solids: ss, SL, EXT: SL, T, C: c, GX: [], GY: [], LAYERS: PAD_LAYERS, LBY, ORDER,
      pad: { length: L, width: W, thickness: T, fallTo, edge: E, drain: D, kerbs: cfg.kerbs }
    };
  }
}
