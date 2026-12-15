// A section's cut concrete (#46c), measured the way a scheduler reads a section: the cut concrete is the one closed
// outline drawn round it. Bars, leaders, the ground line and break marks all have a free end; stripped of every line
// with a free end, the drawing leaves loops, and the biggest is the concrete. From it: the top and bottom of the
// concrete along the cut, then the thickened edges, kerbs, the slab, a drain.
import type { Entity, Pt, Sheet, Text } from "./sheet.ts";

export interface Profile {
  /** Along the cut, drawing mm from the cut's start (its left end on the sheet). */
  length: number;
  /** The slab's soffit (z = 0 here), the top at the edges (inside any kerb) and at the lowest point of the top. */
  thickness: number;
  low: { at: number; top: number };
  /** The thickening at each end: how far below the soffit, its flat bottom, the splay back up. */
  ends: { depth: number; flat: number; splay: number }[];
  /** A kerb on top at each end, or null: width, height, rounded or square. */
  kerbs: ({ width: number; height: number; round: boolean } | null)[];
  /** A drain in the slab: its centre, the rebate and channel cut into the top, the trench under the soffit. */
  drain: { at: number; rebate: number; rebateDepth: number; channel: number; depth: number; base: number; splay: number; below: number } | null;
  /** Bars drawn going up into each end's kerb. */
  barsInKerb: boolean[];
  /** The callouts written in the view. */
  callouts: string[];
  lines: string[];
}

type Seg = { a: Pt; b: Pt; black: boolean };

/** Measures the cut concrete of a section view given in drawing millimetres (see `viewSheet`). */
export function readProfile(view: Sheet): Profile | null {
  const scale = view.paper?.scale ?? 1;
  const black = (e: Entity) => !e.rgb || e.rgb === "#000000";
  // the drawn black lines, small closed shapes (bars cut end-on, hatch marks) left out
  const segs: Seg[] = [];
  for (const e of view.entities) {
    if (!black(e)) continue;
    if (e.kind === "line") segs.push({ a: e.a, b: e.b, black: true });
    else if (e.kind === "pline") {
      const xs = e.pts.map(p => p[0]), ys = e.pts.map(p => p[1]);
      if (e.closed && Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 2 * scale) continue;
      for (let i = 1; i < e.pts.length; i++) segs.push({ a: e.pts[i - 1], b: e.pts[i], black: true });
      if (e.closed && e.pts.length > 2) segs.push({ a: e.pts[e.pts.length - 1], b: e.pts[0], black: true });
    }
  }
  // the outline is a closed loop: join the lines at their ends (0.3 mm on paper), then strip every line with a free
  // end (bars, leaders, the ground line, break marks) until only loops are left; the biggest loop is the cut concrete
  const tol = 0.3 * scale, nodes: Pt[] = [], cell = new Map<string, number[]>();
  const nodeOf = (p: Pt) => {
    const gx = Math.floor(p[0] / tol), gy = Math.floor(p[1] / tol);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gy - 1; j <= gy + 1; j++) for (const n of cell.get(i + "," + j) ?? []) if (Math.hypot(nodes[n][0] - p[0], nodes[n][1] - p[1]) <= tol) return n;
    nodes.push(p); const k = gx + "," + gy; const l = cell.get(k); if (l) l.push(nodes.length - 1); else cell.set(k, [nodes.length - 1]);
    return nodes.length - 1;
  };
  const edges = segs.filter(sg => Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]) > 1e-6).map(sg => ({ sg, u: nodeOf(sg.a), v: nodeOf(sg.b), alive: true })).filter(e => e.u !== e.v);
  const deg = new Map<number, number>();
  for (const e of edges) { deg.set(e.u, (deg.get(e.u) ?? 0) + 1); deg.set(e.v, (deg.get(e.v) ?? 0) + 1); }
  for (let changed = true; changed;) {
    changed = false;
    for (const e of edges) if (e.alive && ((deg.get(e.u) ?? 0) < 2 || (deg.get(e.v) ?? 0) < 2)) { e.alive = false; deg.set(e.u, deg.get(e.u)! - 1); deg.set(e.v, deg.get(e.v)! - 1); changed = true; }
  }
  const live = edges.filter(e => e.alive);
  // loops, as connected groups of what is left
  const parent = new Map<number, number>();
  const find = (n: number): number => { let r = n; while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!; return r; };
  for (const e of live) { const a = find(e.u), b = find(e.v); if (!parent.has(a)) parent.set(a, a); if (!parent.has(b)) parent.set(b, b); if (a !== b) parent.set(a, b); }
  const groups = new Map<number, typeof live>();
  for (const e of live) { const r = find(e.u); const g = groups.get(r); if (g) g.push(e); else groups.set(r, [e]); }
  const area = (g: typeof live) => { const xs = g.flatMap(e => [e.sg.a[0], e.sg.b[0]]), ys = g.flatMap(e => [e.sg.a[1], e.sg.b[1]]); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
  const loop = [...groups.values()].sort((a, b) => area(b) - area(a))[0];
  if (!loop || loop.length < 6) return null;
  const inLoop = new Set(loop.map(e => e.sg));
  // top and bottom of the concrete across the cut: the highest and lowest crossing of the loop at each x
  const x0 = Math.min(...loop.flatMap(e => [e.sg.a[0], e.sg.b[0]])), x1 = Math.max(...loop.flatMap(e => [e.sg.a[0], e.sg.b[0]]));
  const length = x1 - x0;
  const N = Math.min(2000, Math.max(200, Math.round(length / 10))), dx = length / N;
  // the top is the highest crossing (a bumper drawn as its own shape on the slab included); over a drain whose grating
  // or frame is drawn closed over the channel, the concrete's own top is the second crossing (bottom, channel floor,
  // rebate, grating top)
  const topAt: number[] = [], botAt: number[] = [], innerAt: number[] = [];
  for (let i = 0; i <= N; i++) {
    const x = Math.min(x1 - 1e-6, Math.max(x0 + 1e-6, x0 + (i + 0.5) * dx - (i === N ? dx : 0)));
    const zs: number[] = [];
    for (const { sg: p } of loop) {
      const xa = Math.min(p.a[0], p.b[0]), xb = Math.max(p.a[0], p.b[0]);
      if (x < xa || x > xb || xb - xa < 1e-6) continue;
      const z = p.a[1] + ((p.b[1] - p.a[1]) * (x - p.a[0])) / (p.b[0] - p.a[0]);
      if (!zs.some(v => Math.abs(v - z) < 1)) zs.push(z);
    }
    zs.sort((a, b) => a - b);
    topAt.push(zs.length ? zs[zs.length - 1] : -Infinity); botAt.push(zs.length ? zs[0] : Infinity); innerAt.push(zs.length >= 3 ? zs[1] : zs.length ? zs[zs.length - 1] : -Infinity);
  }
  const ok = (v: number) => isFinite(v);
  // the soffit: the commonest bottom level (to 5 mm)
  const hist = new Map<number, number>();
  for (const v of botAt) if (ok(v)) { const k = Math.round(v / 5) * 5; hist.set(k, (hist.get(k) ?? 0) + 1); }
  const bucket = [...hist.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (bucket === undefined) return null;
  const near5 = botAt.filter(v => ok(v) && Math.abs(v - bucket) <= 5).sort((a, b) => a - b);
  const soffit = near5[Math.floor(near5.length / 2)];
  // sizes along the cut taken at the outline's own corners (the samples are 1/N of the cut apart)
  const vx = [...new Set(loop.flatMap(e => [e.sg.a[0], e.sg.b[0]]).map(v => Math.round((v - x0) * 10) / 10))].sort((a, b) => a - b);
  const snap = (x: number) => { let best = x, d = 2.5 * dx; for (const v of vx) if (Math.abs(v - x) < d) { d = Math.abs(v - x); best = v; } return best; };
  const X = (i: number) => i * dx;   // along the cut from its start
  const top = topAt.map(v => v - soffit), bot = botAt.map(v => v - soffit), inner = innerAt.map(v => v - soffit);
  const lines: string[] = [];
  // ---- the ends: thickening (bottom below the soffit) and kerbs (top above the slab's top)
  const endInfo = (fromLeft: boolean) => {
    const idx = (k: number) => (fromLeft ? k : N - k);
    let k = 0;
    while (k < N / 2 && !ok(bot[idx(k)])) k++;
    const depth = -Math.min(...Array.from({ length: Math.floor(N / 4) }, (_, j) => bot[idx(j)]).filter(ok));
    // the flat: while the bottom stays within 5 of the lowest; the splay: until it reaches the soffit
    let f = k; while (f < N / 2 && ok(bot[idx(f)]) && bot[idx(f)] <= -depth + 5) f++;
    let s = f; while (s < N / 2 && ok(bot[idx(s)]) && bot[idx(s)] < -2) s++;
    const at = (j: number) => (fromLeft ? snap(X(j)) : length - snap(length - X(j)));   // from this end
    const flat = at(f) - at(k), splay = at(s) - at(f);
    // a kerb: from the end, the top rises to its highest, then comes down its inner face (rounded or square) to the
    // slab, where the top runs on nearly level; a sample with no top drawn over it is skipped
    const okT = (j: number) => j >= 0 && j <= N && ok(top[idx(j)]) && top[idx(j)] > bot[idx(j)] + 1;
    let mI = 0, mV = -Infinity;
    for (let j = 0; j < N / 6; j++) if (okT(j) && top[idx(j)] > mV) { mV = top[idx(j)]; mI = j; }
    let w = mI, past = -1;
    for (let j = mI; j < N / 4; j++) if (okT(j) && top[idx(j)] < mV - 40) { past = j; break; }
    if (past >= 0) for (let j = past; j < N / 4; j++) if (okT(j) && okT(j + 3) && Math.abs(top[idx(j)] - top[idx(j + 3)]) < 6) { w = j; break; }
    const slabTop = top[idx(w)], kerbTop = mV;
    const kerb = kerbTop - slabTop > 40 ? { width: Math.round(at(w)), height: Math.round(kerbTop - slabTop), round: top[idx(0)] < kerbTop - 8 } : null;
    if (!kerb) w = 0;
    return { depth: Math.round(depth), flat: Math.round(flat), splay: Math.round(splay), kerb, slabTop: Math.round(slabTop), kerbIdx: w };
  };
  // a measured size is read as the dimension figure it is drawn with when one is within 8 % (a scheduler reads
  // the figure, not the scale), else to the nearest 5
  const figures = view.entities.filter((e): e is Text => e.kind === "text").flatMap(t => t.text.split(/\s+/)).filter(w => /^\d{2,5}$/.test(w)).map(Number);
  const fig = (v: number) => { const f = figures.filter(g => Math.abs(g - v) <= Math.max(10, 0.08 * v)).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]; return f ?? Math.round(v / 5) * 5; };
  const L0r = endInfo(true), L1r = endInfo(false);
  const tidy = (E: typeof L0r) => ({ ...E, depth: fig(E.depth), flat: fig(E.flat), splay: fig(E.splay), kerb: E.kerb ? { ...E.kerb, width: fig(E.kerb.width), height: fig(E.kerb.height) } : null });
  const L0 = tidy(L0r), L1 = tidy(L1r);
  // ---- a drain: in the middle half, the top dropping in two steps (rebate, channel) and the bottom in a trench
  let drain: Profile["drain"] = null;
  {
    const mid = Array.from({ length: N + 1 }, (_, i) => i).filter(i => X(i) > length / 4 && X(i) < (3 * length) / 4);
    const trench = mid.filter(i => ok(bot[i]) && bot[i] < -20);
    if (trench.length > 3) {
      const ta = trench[0], tb = trench[trench.length - 1];
      const below = -Math.min(...trench.map(i => bot[i]));
      const base = trench.filter(i => bot[i] <= -below + 5);
      const at = (X(ta) + X(tb)) / 2;
      // the top over the trench: the rebate (first step down) and the channel (the deepest)
      const over = mid.filter(i => Math.abs(X(i) - at) < (X(tb) - X(ta)) / 2);
      const edgeTop = Math.max(...over.map(i => inner[i]).filter(ok).filter(v => v > 0));
      const tops = over.filter(i => ok(inner[i]));
      const lowest = Math.min(...tops.map(i => inner[i]));
      const cut = tops.filter(i => inner[i] < edgeTop - 20);
      const chan = tops.filter(i => inner[i] <= lowest + 5);
      if (cut.length > 2 && chan.length > 2) {
        const rebateDepth = edgeTop - Math.max(...cut.map(i => inner[i]));
        drain = {
          at: Math.round(at), rebate: fig(X(cut[cut.length - 1]) - X(cut[0]) + dx), rebateDepth: fig(rebateDepth),
          channel: fig(X(chan[chan.length - 1]) - X(chan[0]) + dx), depth: fig(edgeTop - lowest),
          base: fig(X(base[base.length - 1]) - X(base[0]) + dx), splay: fig((X(base[0]) - X(ta) + X(tb) - X(base[base.length - 1])) / 2), below: fig(below)
        };
        lines.push("Drain at " + drain.at + ": rebate " + drain.rebate + " × " + drain.rebateDepth + ", channel " + drain.channel + " wide " + drain.depth + " below the top, trench " + drain.base + " wide, " + drain.below + " under the slab");
      }
    }
  }
  // the top's lowest point outside a drain (a fall)
  const outsideDrain = (i: number) => !drain || Math.abs(X(i) - drain.at) > drain.rebate / 2 + 2 * dx;
  const inside = Array.from({ length: N + 1 }, (_, i) => i).filter(i => ok(top[i]) && i > L0.kerbIdx + 2 && i < N - L1.kerbIdx - 2 && outsideDrain(i));
  const lowI = inside.reduce((m, i) => (top[i] < top[m] ? i : m), inside[0] ?? 0);
  const thickness = Math.round((L0.slabTop + L1.slabTop) / 2);
  // bars going up into a kerb: a black line with concrete on both sides inside the kerb
  const barsInKerb = [L0, L1].map((E, j) => {
    if (!E.kerb) return false;
    const xa = j === 0 ? x0 : x1 - E.kerb.width, xb = j === 0 ? x0 + E.kerb.width : x1, zMin = soffit + E.slabTop + 10;
    // a bar: a black line that is not the outline, standing inside the kerb above the slab
    return segs.some(s => !inLoop.has(s) && Math.min(s.a[0], s.b[0]) >= xa + 0.2 * scale && Math.max(s.a[0], s.b[0]) <= xb - 0.2 * scale && Math.max(s.a[1], s.b[1]) > zMin && Math.abs(s.b[1] - s.a[1]) > Math.abs(s.b[0] - s.a[0]));
  });
  const callouts = view.entities.filter((e): e is Text => e.kind === "text").map(t => t.text.replace(/\n/g, " ").trim()).filter(t => /\b\d*-?[NRLY]\d{1,2}\b/.test(t));
  lines.unshift("Cut " + Math.round(length) + " long; slab " + thickness + " at the edges" + (inside.length ? ", " + Math.round(top[lowI]) + " at its lowest" : ""),
    ...[L0, L1].map((E, j) => (j ? "Right" : "Left") + " end: thickened " + E.depth + " below the soffit, " + E.flat + " flat + " + E.splay + " splay" + (E.kerb ? "; kerb " + E.kerb.width + " × " + E.kerb.height + (E.kerb.round ? " rounded" : "") + (barsInKerb[j] ? ", bars up into it" : "") : "")));
  return {
    length: Math.round(length), thickness, low: { at: Math.round(X(lowI)), top: Math.round(top[lowI]) },
    ends: [L0, L1].map(E => ({ depth: E.depth, flat: E.flat, splay: E.splay })), kerbs: [L0.kerb, L1.kerb], drain, barsInKerb, callouts, lines
  };
}
