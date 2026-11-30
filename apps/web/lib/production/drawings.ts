// The measured mould drawings of the /production page as SVG markup, drawn as engineering sheets: white paper, ink
// line weights (outlines 1.4, parts 1.0, dimensions and hatching 0.6), section hatching (AS 1100: concrete stipple,
// steel cut solid), centre lines and section marks, arrowed dimensions with extension lines, numbered balloons and a
// title strip. Each builder takes the block and the size of the box it is drawn into (px) and returns the inside of
// an <svg>; every number in it comes from footings.ts or the engine's model of the cage (the section draws the real
// lig and the bars it cuts). Text is drawn at one size whatever the scale.
import { adapterHeight, bridgeLength, endRibs, footprint, magnets, sideRibs, BED_END, MAGNET, OVERRUN, SHUTTER, type BedRow, type Block, type P3 } from "./footings";

type P2 = [number, number];
/** Ink and tones on the paper. */
export const INK = { ink: "#1b2026", paper: "#ffffff", tone: "#eef0f2", steel: "#d6dbe0", block: "#f6f6f4", bed: "#e6e9ec", red: "#b3261e" };
const n1 = (v: number) => Math.round(v * 10) / 10;
const LW = { thick: 1.4, mid: 1, thin: 0.6 };
const TXT = `fill="${INK.ink}" font-family="var(--font-sans)"`;
const HALO = `style="stroke:${INK.paper};stroke-width:3px;paint-order:stroke"`;

/** Hatch patterns for one drawing (ids carry the drawing's name, so several drawings can share a page). */
const defs = (id: string) => `<defs>
<pattern id="${id}-steel" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${INK.ink}" stroke-width=".6"/></pattern>
<pattern id="${id}-rubber" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="4" stroke="${INK.ink}" stroke-width=".5"/></pattern>
<pattern id="${id}-conc" width="34" height="30" patternUnits="userSpaceOnUse"><rect width="34" height="30" fill="${INK.block}"/>
<circle cx="4" cy="5" r=".7" fill="${INK.ink}"/><circle cx="19" cy="3" r=".6" fill="${INK.ink}"/><circle cx="28" cy="13" r=".7" fill="${INK.ink}"/><circle cx="9" cy="21" r=".6" fill="${INK.ink}"/><circle cx="24" cy="26" r=".7" fill="${INK.ink}"/><circle cx="14" cy="12" r=".5" fill="${INK.ink}"/>
<path d="M8 10l3.2 -1.4l.6 3z M25 20l3 1.2l-2.6 1.8z M17 25l2.4 -2l1 2.6z" fill="none" stroke="${INK.ink}" stroke-width=".5"/></pattern>
<marker id="${id}-arw" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 1.4L10 5L0 8.6z" fill="${INK.ink}"/></marker>
</defs>`;

interface DimOpt { side?: 1 | -1; ext?: [P2, P2][] }
/** A dimension from a to b (px): extension lines, the line, filled arrowheads (outside when short), the figure. */
function dim(a: P2, b: P2, label: string | number, o: DimOpt = {}): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  let s = "";
  for (const e of o.ext ?? []) s += `<line x1="${n1(e[0][0])}" y1="${n1(e[0][1])}" x2="${n1(e[1][0])}" y2="${n1(e[1][1])}" stroke="${INK.ink}" stroke-width="${LW.thin}"/>`;
  const head = (p: P2, vx: number, vy: number) => { const l = 7, w = 2.2, bx = p[0] - vx * l, by = p[1] - vy * l; return `<path d="M${n1(p[0])} ${n1(p[1])}L${n1(bx - vy * w)} ${n1(by + vx * w)}L${n1(bx + vy * w)} ${n1(by - vx * w)}Z" fill="${INK.ink}"/>`; };
  const inside = len > 24, out = inside ? 0 : 11;
  s += `<line x1="${n1(a[0] - ux * out)}" y1="${n1(a[1] - uy * out)}" x2="${n1(b[0] + ux * out)}" y2="${n1(b[1] + uy * out)}" stroke="${INK.ink}" stroke-width="${LW.thin}"/>`;
  s += inside ? head(a, -ux, -uy) + head(b, ux, uy) : head(a, ux, uy) + head(b, -ux, -uy);
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
  const r = (ang * Math.PI) / 180, g = (o.side ?? -1) * 7, x = n1((a[0] + b[0]) / 2 - Math.sin(r) * g), y = n1((a[1] + b[1]) / 2 + Math.cos(r) * g);
  return s + `<text x="${x}" y="${y}" transform="rotate(${n1(ang)} ${x} ${y})" font-size="11" text-anchor="middle" dominant-baseline="middle" ${TXT} ${HALO}>${label}</text>`;
}
const rect = (x: number, y: number, w: number, h: number, fill: string, stroke = INK.ink, sw: number = LW.mid, more = "") =>
  `<rect x="${n1(Math.min(x, x + w))}" y="${n1(Math.min(y, y + h))}" width="${n1(Math.abs(w))}" height="${n1(Math.abs(h))}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${more}/>`;
const line = (a: P2, b: P2, sw: number = LW.mid, more = "") => `<line x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(b[0])}" y2="${n1(b[1])}" stroke="${INK.ink}" stroke-width="${sw}" ${more}/>`;
const CHAIN = `stroke-dasharray="16 3 2 3"`, HIDDEN = `stroke-dasharray="5 3"`, PHANTOM = `stroke-dasharray="14 3 3 3 3 3"`;
const text = (x: number, y: number, t: string, anchor = "start", size = 10.5, more = "") => `<text x="${n1(x)}" y="${n1(y)}" font-size="${size}" text-anchor="${anchor}" dominant-baseline="middle" ${TXT} ${HALO} ${more}>${t}</text>`;
/** A note with a leader: the text, a shoulder, a line to the part ending in an arrowhead. */
function note(id: string, at: P2, to: P2, t: string, anchor: "start" | "end" = "start"): string {
  const sh = anchor === "start" ? -4 : 4;
  return `<polyline points="${n1(at[0] + sh)},${n1(at[1])} ${n1(at[0] + sh * 3)},${n1(at[1])} ${n1(to[0])},${n1(to[1])}" fill="none" stroke="${INK.ink}" stroke-width="${LW.thin}" marker-end="url(#${id}-arw)"/>` + text(at[0], at[1], t.toUpperCase(), anchor, 10, `letter-spacing=".04em"`);
}
/** A numbered balloon with its leader to the part (a dot on the part). */
function balloon(at: P2, to: P2, n: number): string {
  const dx = to[0] - at[0], dy = to[1] - at[1], l = Math.hypot(dx, dy) || 1;
  return `<line x1="${n1(at[0] + (dx / l) * 8)}" y1="${n1(at[1] + (dy / l) * 8)}" x2="${n1(to[0])}" y2="${n1(to[1])}" stroke="${INK.ink}" stroke-width="${LW.thin}"/><circle cx="${n1(to[0])}" cy="${n1(to[1])}" r="1.8" fill="${INK.ink}"/>`
    + `<circle cx="${n1(at[0])}" cy="${n1(at[1])}" r="8" fill="${INK.paper}" stroke="${INK.ink}" stroke-width="${LW.mid}"/><text x="${n1(at[0])}" y="${n1(at[1] + 0.5)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle" ${TXT}>${n}</text>`;
}
const chainH = (X: (v: number) => number, pts: number[], y: number, lab: (string | number)[] | null, o: DimOpt = {}) => pts.slice(0, -1).map((p, i) => dim([X(p), y], [X(pts[i + 1]), y], lab ? lab[i] : Math.round(pts[i + 1] - p), i === 0 ? o : { side: o.side })).join("");
const chainV = (Y: (v: number) => number, pts: number[], x: number, lab: (string | number)[], o: DimOpt = {}) => pts.slice(0, -1).map((p, i) => dim([x, Y(p)], [x, Y(pts[i + 1])], lab[i], i === 0 ? { side: o.side ?? -1, ext: o.ext } : { side: o.side ?? -1 })).join("");

/** The sheet: a border and a title strip under the drawing; `draw` gets the drawing area (px). */
const STRIP = 26;
/** Each drawing's margins for its dimensions (px) and its extent (mm across, mm down). */
const PAD = { plan: [50, 98, 58, 104], section: [70, 96, 30, 64], shutter: [50, 64, 36, 88], bed: [46, 20, 40, 62] } as const;
const span = (kind: keyof typeof PAD, b: Block, bed?: P2): P2 => {
  const m = magnets(b);
  return kind === "plan" ? [b.L + 520, b.W + 520] : kind === "section" ? [b.W + 680, b.H + 130] : kind === "bed" ? bed ?? [36000, 2400] : [m.sideLen + 40, b.H];
};
/** The height (px) a drawing wants at a width, so it fills its sheet without blank paper under it. */
export function naturalHeight(kind: "plan" | "section" | "side" | "end" | "bed", b: Block, w: number, bed?: P2): number {
  const k = kind === "side" || kind === "end" ? "shutter" : kind, [pl, pr, pt, pb] = PAD[k];
  const [xr, yr] = kind === "end" ? [b.W + 40, b.H] : span(k, b, bed);
  return 44 + pt + pb + (yr * Math.max(40, w - 18 - pl - pr)) / xr;
}
function sheet(id: string, w: number, h: number, title: string, b: Block, no: string, draw: (x: number, y: number, dw: number, dh: number) => string): string {
  const x = 3, y = 3, iw = w - 6, ih = h - 6, ty = y + ih - STRIP;
  let s = defs(id) + rect(0, 0, w, h, INK.paper, "none", 0) + rect(x, y, iw, ih, "none", INK.ink, LW.thick);
  s += draw(x + 6, y + 6, iw - 12, ih - STRIP - 12);
  s += rect(x, ty, iw, STRIP, INK.paper, INK.ink, LW.thick);
  const cells: [string, number][] = iw > 520 ? [[title, 0.46], [`${b.id} · ${b.L} × ${b.W} × ${b.H}`, 0.24], ["Units mm", 0.13], [no, 0.17]] : [[title, 0.7], [no, 0.3]];
  let cx = x;
  cells.forEach(([t, f], i) => {
    const cw = iw * f;
    if (i) s += line([cx, ty], [cx, ty + STRIP], LW.mid);
    s += `<text x="${n1(cx + 8)}" y="${n1(ty + STRIP / 2 + 0.5)}" font-size="${i ? 10.5 : 11.5}" font-weight="${i ? 500 : 700}" letter-spacing=".06em" dominant-baseline="middle" ${TXT}>${t.toUpperCase().replace(/\bMM\b/g, "mm")}</text>`;
    cx += cw;
  });
  return s;
}

/** Plan of one mould on the bed: block, shutters, magnets, anchor bridges and pin jig, with running dimensions. */
export function planSvg(b: Block, w: number, h: number): string {
  return sheet("pl", w, h, "Plan — mould on the bed", b, "Drg 1 of 5", (ax, ay, aw, ah) => {
    const { L, W } = b, m = magnets(b), mo = SHUTTER + MAGNET.gap, mw = MAGNET.out, far = mo + mw;
    const x0 = -260, x1 = L + 260, z0 = -260, z1 = W + 260, [pl, pr, pt, pb] = PAD.plan;
    const k = Math.min((aw - pl - pr) / (x1 - x0), (ah - pt - pb) / (z1 - z0)), ox = ax + (aw - pl - pr - (x1 - x0) * k) / 2;
    const X = (x: number) => ox + pl + (x - x0) * k, Y = (z: number) => ay + pt + (z - z0) * k;
    let g = rect(X(x0), Y(z0), (x1 - x0) * k, (z1 - z0) * k, INK.bed, "none", 0);
    g += rect(X(0), Y(0), L * k, W * k, INK.block, INK.ink, LW.thick);
    // shutters: outline, the 6 mm face as the heavy inside line
    for (const [zA, zB] of [[-SHUTTER, 0], [W, W + SHUTTER]]) g += rect(X(-OVERRUN), Y(zA), (L + 2 * OVERRUN) * k, (zB - zA) * k, INK.steel, INK.ink, LW.mid);
    for (const [xA, xB] of [[-SHUTTER, 0], [L, L + SHUTTER]]) g += rect(X(xA), Y(0), (xB - xA) * k, W * k, INK.steel, INK.ink, LW.mid);
    for (const x of sideRibs(b)) for (const [zA, zB] of [[-SHUTTER, -6], [W + 6, W + SHUTTER]]) g += line([X(x - OVERRUN), Y(zA)], [X(x - OVERRUN), Y(zB)], LW.thin);
    // magnets (hatched, bought in)
    for (const x of m.sideAt) for (const zA of [-far, W + mo]) g += rect(X(x - MAGNET.along / 2), Y(zA), MAGNET.along * k, mw * k, `url(#pl-steel)`, INK.ink, LW.mid);
    for (const z of m.endAt) for (const xA of [-far - 10, L + mo]) g += rect(X(xA), Y(z - 70), MAGNET.along * k, 140 * k, `url(#pl-steel)`, INK.ink, LW.mid);
    // centre lines, anchor bridges (phantom: removed after the set), formers and pins with centre marks
    g += line([X(-200), Y(W / 2)], [X(L + 200), Y(W / 2)], LW.thin, CHAIN) + line([X(L / 2), Y(-200)], [X(L / 2), Y(W + 200)], LW.thin, CHAIN);
    g += text(X(L + 205), Y(W / 2) - 7, "CL", "start", 9.5) + text(X(L / 2) + 5, Y(-205), "CL", "start", 9.5);
    for (const x of b.anchors) {
      g += rect(X(x - 38), Y(-(bridgeLength(b) - W) / 2), 76 * k, bridgeLength(b) * k, "none", INK.ink, LW.mid, PHANTOM);
      g += `<circle cx="${n1(X(x))}" cy="${n1(Y(W / 2))}" r="${n1(Math.max(3, 45 * k))}" fill="url(#pl-rubber)" stroke="${INK.ink}" stroke-width="${LW.mid}"/>`;
    }
    for (const p of b.pins) {
      g += rect(X(p[0] - 25), Y(-120), 50 * k, (W + 240) * k, "none", INK.ink, LW.thin, PHANTOM);
      g += `<circle cx="${n1(X(p[0]))}" cy="${n1(Y(p[1]))}" r="3" fill="${INK.paper}" stroke="${INK.ink}" stroke-width="${LW.mid}"/>` + line([X(p[0]) - 6, Y(p[1])], [X(p[0]) + 6, Y(p[1])], LW.thin) + line([X(p[0]), Y(p[1]) - 6], [X(p[0]), Y(p[1]) + 6], LW.thin);
    }
    // section mark A–A through the last anchor, looking towards the near end
    const xa = b.anchors[b.anchors.length - 1] ?? L / 2;
    for (const [zA, zB, lab] of [[-far - 60, -far - 10, "top"], [W + far + 10, W + far + 60, "bot"]] as [number, number, string][]) {
      g += line([X(xa), Y(zA)], [X(xa), Y(zB)], 2.2);
      const yy = lab === "top" ? Y(zA) : Y(zB);
      g += `<path d="M${n1(X(xa))} ${n1(yy)}h-14" stroke="${INK.ink}" stroke-width="${LW.mid}" marker-end="url(#pl-arw)"/>` + text(X(xa) - 20, yy + (lab === "top" ? -7 : 7), "A", "middle", 12, `font-weight="700"`);
    }
    // notes
    const nx = X(Math.min(L * 0.3, 900)), mx0 = m.sideAt[1] ?? m.sideAt[0];
    g += note("pl", [nx, Y(W * 0.28)], [X(Math.min(L * 0.2, 600)), Y(-SHUTTER / 2)], "Side shutter");
    g += note("pl", [nx, Y(W * 0.72)], [X(mx0), Y(W + mo + mw / 2)], "Magnet (typ.)");
    if (b.pins.length) g += text(X(b.pins[0][0]) + 9, Y(b.pins[0][1]) + 11, `PIN ${b.pins[0][0]} / ${b.pins[0][1]}`, "start", 9.5);
    // above: the inside length and the anchors
    const a0 = b.anchors[0], a1 = b.anchors[b.anchors.length - 1], top = ay + pt;
    g += dim([X(0), top - 44], [X(L), top - 44], `${L} INSIDE`, { ext: [[[X(0), Y(-SHUTTER) - 3], [X(0), top - 48]], [[X(L), Y(-SHUTTER) - 3], [X(L), top - 48]]] });
    if (b.anchors.length > 1) g += chainH(X, [0, a0, a1, L], top - 20, [`${a0}`, `${a1 - a0}`, `${L - a1}`], { ext: [[[X(a0), Y(-(bridgeLength(b) - W) / 2) - 3], [X(a0), top - 24]], [[X(a1), Y(-(bridgeLength(b) - W) / 2) - 3], [X(a1), top - 24]]] });
    // below: magnets, overrun, shutter, the mould on the bed
    const yb = Y(z1);
    g += chainH(X, [-OVERRUN, ...m.sideAt, L + OVERRUN], yb + 14, null, { side: 1, ext: [...m.sideAt.map(x => [[X(x), Y(W + far) + 3], [X(x), yb + 18]] as [P2, P2]), [[X(-OVERRUN), Y(W + SHUTTER) + 3], [X(-OVERRUN), yb + 18]], [[X(L + OVERRUN), Y(W + SHUTTER) + 3], [X(L + OVERRUN), yb + 18]]] });
    g += chainH(X, [-OVERRUN, 0, L, L + OVERRUN], yb + 38, [`${OVERRUN}`, `${L}`, `${OVERRUN}`], { side: 1 });
    g += dim([X(-OVERRUN), yb + 62], [X(L + OVERRUN), yb + 62], `${m.sideLen} SIDE SHUTTER · ${m.perSide} MAGNETS EACH SIDE`, { side: 1 });
    const fp = footprint(b);
    g += dim([X(-far - 10), yb + 86], [X(L + far + 10), yb + 86], `${fp.along} OVERALL ON THE BED`, { side: 1, ext: [[[X(-far - 10), Y(W / 2)], [X(-far - 10), yb + 90]], [[X(L + far + 10), Y(W / 2)], [X(L + far + 10), yb + 90]]] });
    // right: centre line, shutters, overall width
    const xr = X(x1);
    g += chainV(Y, [0, W / 2, W], xr + 12, [`${W / 2}`, `${W / 2}`], { ext: [[[X(L + SHUTTER) + 3, Y(0)], [xr + 16, Y(0)]], [[X(L + SHUTTER) + 3, Y(W)], [xr + 16, Y(W)]], [[X(L + 205), Y(W / 2)], [xr + 16, Y(W / 2)]]] });
    g += dim([xr + 38, Y(-SHUTTER)], [xr + 38, Y(W + SHUTTER)], `${W + 2 * SHUTTER} SHUTTERS`, { side: -1, ext: [[[X(L + OVERRUN) + 3, Y(-SHUTTER)], [xr + 42, Y(-SHUTTER)]], [[X(L + OVERRUN) + 3, Y(W + SHUTTER)], [xr + 42, Y(W + SHUTTER)]]] });
    g += dim([xr + 64, Y(-far)], [xr + 64, Y(W + far)], `${fp.across} OVERALL`, { side: -1, ext: [[[X(L + OVERRUN) + 3, Y(-far)], [xr + 68, Y(-far)]], [[X(L + OVERRUN) + 3, Y(W + far)], [xr + 68, Y(W + far)]]] });
    // left: the end magnets
    const zs = [0, ...m.endAt, W];
    g += chainV(Y, zs, ox + pl - 22, zs.slice(1).map((z, i) => Math.round(z - zs[i])), { side: 1, ext: m.endAt.map(z => [[X(-far - 10) - 3, Y(z)], [ox + pl - 18, Y(z)]] as [P2, P2]) });
    return g;
  });
}

/** The numbered parts of the section, in the order of its balloons. */
export const SECTION_KEY = [
  "Face plate 6 mm, inside face to the chalk line", "Rib 60 × 6 at 400 (seen beyond)", "Top and bottom flange 60 × 6", "Shuttering magnet 150 × 140 × 85, 1,350–1,800 kg",
  "Adapter plate 100 wide + 16 mm brace to the rib", "Anchor bridge RHS 75 × 50 × 3, clamp plates 120 × 90 × 12", "2.5 t recess former and Swift anchor", "Cage: lig and bars as scheduled, 50 cover", "50 mm chair", "Steel casting bed"
];

/** Where a bar crosses the plane x = x0 (across, up), or null. */
function cut(path: P3[], x0: number): P2 | null {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], c = path[i + 1];
    if ((a[0] - x0) * (c[0] - x0) <= 0 && Math.abs(c[0] - a[0]) > 1e-6) { const t = (x0 - a[0]) / (c[0] - a[0]); return [a[1] + t * (c[1] - a[1]), a[2] + t * (c[2] - a[2])]; }
  }
  return null;
}
/** Section A–A across the mould at an anchor: bed, shutters, magnets and adapters, the cage as cut, the bridge. */
export function sectionSvg(b: Block, w: number, h: number): string {
  return sheet("se", w, h, "Section A–A at an anchor", b, "Drg 2 of 5", (ax, ay, aw, ah) => {
    const { L, W, H } = b, c = b.cover, hp = adapterHeight(b), mo = SHUTTER + MAGNET.gap, far = mo + MAGNET.out, bl = bridgeLength(b), lap = (bl - W) / 2;
    const xa = b.anchors[b.anchors.length - 1] ?? L / 2;
    const z0 = -340, z1 = W + 340, y0 = -40, y1 = H + 90, [pl, pr, pt, pb] = PAD.section;
    const k = Math.min((aw - pl - pr) / (z1 - z0), (ah - pt - pb) / (y1 - y0)), ox = ax + (aw - pl - pr - (z1 - z0) * k) / 2;
    const X = (z: number) => ox + pl + (z - z0) * k, Y = (y: number) => ay + pt + (y1 - y) * k;
    // the bed plate, cut (steel hatch); the block as cast (concrete)
    let g = rect(X(z0), Y(0), (z1 - z0) * k, 30 * k, `url(#se-steel)`, INK.ink, LW.mid);
    g += rect(X(0), Y(H), W * k, H * k, `url(#se-conc)`, INK.ink, LW.thick);
    // the cage as cut: the ligs of the set nearest the section along their drawn path (ties left out for clarity),
    // and the bars cut as solid dots
    const flat = b.bars.filter(r => { const xs = r.path.map(p => p[0]); return /^L/.test(r.layer) && Math.max(...xs) - Math.min(...xs) < 150; });
    const mid = (r: Block["bars"][number]) => r.path.reduce((s, p) => s + p[0], 0) / r.path.length;
    const near = flat.length ? flat.reduce((a, r) => (Math.abs(mid(r) - xa) < Math.abs(mid(a) - xa) ? r : a)) : null;
    for (const r of flat.filter(r => near && Math.abs(mid(r) - mid(near)) < 80)) g += `<polyline points="${r.path.map(p => `${n1(X(p[1]))},${n1(Y(p[2]))}`).join(" ")}" fill="none" stroke="${INK.ink}" stroke-width="${n1(Math.max(1.6, 2 * r.r * k))}" stroke-linejoin="round"/>`;
    for (const r of b.bars) { const xs = r.path.map(p => p[0]); if (Math.max(...xs) - Math.min(...xs) < L * 0.5) continue; const q = cut(r.path, xa); if (q) g += `<circle cx="${n1(X(q[0]))}" cy="${n1(Y(q[1]))}" r="${n1(Math.max(2.2, r.r * k))}" fill="${INK.ink}"/>`; }
    for (const z of endRibs(b)) g += `<path d="M${n1(X(z - 22))} ${n1(Y(0))}L${n1(X(z))} ${n1(Y(50))}L${n1(X(z + 22))} ${n1(Y(0))}Z" fill="${INK.paper}" stroke="${INK.ink}" stroke-width="${LW.thin}"/>`;
    // the shutters: plate and flanges cut (solid), the rib seen beyond (outline); magnet, adapter, brace seen beyond
    for (const [base, s] of [[0, -1], [W, 1]] as P2[]) {
      const z = (v: number) => base + s * v;
      const R = (a1: number, a2: number, v0: number, v1: number, fill: string, sw: number = LW.mid, more = "") => rect(X(Math.min(z(a1), z(a2))), Y(v1), Math.abs(z(a2) - z(a1)) * k, (v1 - v0) * k, fill, INK.ink, sw, more);
      g += R(6, SHUTTER, 6, H - 6, INK.paper, LW.thin) + R(0, 6, 0, H, INK.ink, 0) + R(6, SHUTTER, H - 6, H, INK.ink, 0) + R(6, SHUTTER, 0, 6, INK.ink, 0);
      g += R(mo, far, 0, MAGNET.high, `url(#se-steel)`) + R(110, 190, MAGNET.high, MAGNET.high + 18, INK.tone, LW.thin) + R(SHUTTER, SHUTTER + 8, 0, hp, INK.steel, LW.thin);
      g += line([X(z(172)), Y(MAGNET.high)], [X(z(72)), Y(hp)], Math.max(1.4, 16 * k));
    }
    // the anchor bridge and its clamp plates; the recess former; the cast-ins from the engine at this section
    g += rect(X(-lap), Y(H + 50), bl * k, 50 * k, INK.tone, INK.ink, LW.mid) + line([X(-lap), Y(H + 47)], [X(W + lap), Y(H + 47)], LW.thin, HIDDEN) + line([X(-lap), Y(H + 3)], [X(W + lap), Y(H + 3)], LW.thin, HIDDEN);
    g += rect(X(-122), Y(H + 60), 24 * k, 120 * k, INK.tone, INK.ink, LW.mid) + rect(X(W + 98), Y(H + 60), 24 * k, 120 * k, INK.tone, INK.ink, LW.mid);
    const ya = W / 2;
    g += `<path d="M${n1(X(ya - 45))} ${n1(Y(H))} A ${n1(45 * k)} ${n1(45 * k)} 0 0 0 ${n1(X(ya + 45))} ${n1(Y(H))} Z" fill="url(#se-rubber)" stroke="${INK.ink}" stroke-width="${LW.mid}"/>`;
    for (const p of b.parts) if (Math.abs(p.a[0] - xa) < 60 && Math.abs(p.b[0] - xa) < 60) {
      const zA = Math.min(p.a[2], p.b[2]), zB = Math.max(p.a[2], p.b[2]), yA = Math.min(p.a[1], p.b[1]), yB = Math.max(p.a[1], p.b[1]);
      g += rect(X(yA - p.r), Y(zB), (yB - yA + 2 * p.r) * k, (zB - zA) * k, INK.steel, INK.ink, LW.mid);
    }
    // centre line
    g += line([X(W / 2), Y(-30)], [X(W / 2), Y(H + 80)], LW.thin, CHAIN);
    // below: magnet, gap and shutter, inside, overall
    const yb = Y(-30), across = [-far, -mo, 0, W, W + mo, W + far];
    g += chainH(X, across, yb + 14, [`${MAGNET.out}`, `${mo}`, `${W}`, `${mo}`, `${MAGNET.out}`], { side: 1, ext: across.map(z => [[X(z), Y(0) + 3], [X(z), yb + 18]] as [P2, P2]) });
    g += dim([X(-far), yb + 38], [X(W + far), yb + 38], `${W + 2 * far} OVERALL`, { side: 1 });
    g += dim([X(-lap), Y(H + 50) - 14], [X(W + lap), Y(H + 50) - 14], `${bl} ANCHOR BRIDGE`, { ext: [[[X(-lap), Y(H + 50) - 3], [X(-lap), Y(H + 50) - 18]], [[X(W + lap), Y(H + 50) - 3], [X(W + lap), Y(H + 50) - 18]]] });
    // right: cover, lig, cover; the shutter; the bridge
    const xr = X(z1);
    g += chainV(Y, [0, c, H - c, H], xr + 12, [`${c}`, `${H - 2 * c}`, `${c}`], { ext: [[[X(W + far) + 3, Y(0)], [xr + 16, Y(0)]], [[X(W - c) + 3, Y(c)], [xr + 16, Y(c)]], [[X(W - c) + 3, Y(H - c)], [xr + 16, Y(H - c)]], [[X(W + SHUTTER) + 3, Y(H)], [xr + 16, Y(H)]]] });
    g += dim([xr + 38, Y(0)], [xr + 38, Y(H)], `${H} SHUTTER`, { side: -1 });
    g += dim([xr + 64, Y(H)], [xr + 64, Y(H + 50)], "50", { side: -1, ext: [[[X(W + lap) + 3, Y(H + 50)], [xr + 68, Y(H + 50)]]] });
    // left: the magnet and the adapter
    g += dim([ox + pl - 14, Y(0)], [ox + pl - 14, Y(MAGNET.high)], `${MAGNET.high}`, { side: 1, ext: [[[X(-far) - 3, Y(MAGNET.high)], [ox + pl - 10, Y(MAGNET.high)]]] });
    g += dim([ox + pl - 40, Y(0)], [ox + pl - 40, Y(hp)], `${hp} ADAPTER`, { side: 1, ext: [[[X(-SHUTTER - 8) - 3, Y(hp)], [ox + pl - 36, Y(hp)]]] });
    // balloons round the section, leaders to the parts
    // 1–3 in a column right of the right-hand shutter, 4–5 left of the left-hand magnet, the rest on their parts
    const colR = X(W + 290), colL = X(-290), gap = 20;
    const yR = [Y(H * 0.45), Math.min(Y(H * 0.45) - gap, Y(H * 0.75)), Math.min(Y(H * 0.45) - 2 * gap, Y(H + 25))];
    const B: [P2, P2][] = [
      [[colR, yR[0]], [X(W + 3), Y(H * 0.45)]], [[colR, yR[1]], [X(W + 36), Y(H * 0.72)]], [[colR, yR[2]], [X(W + 36), Y(H - 3)]],
      [[colL, Y(MAGNET.high + 45)], [X(-150), Y(MAGNET.high * 0.6)]], [[colL, Math.min(Y(MAGNET.high + 45) - gap, Y(hp + 30))], [X(-70), Y(hp * 0.8)]], [[X(W / 2 + 230), Y(H + 84)], [X(W / 2 + 190), Y(H + 50)]],
      [[X(ya - 150), Y(H - 55)], [X(ya - 28), Y(H - 22)]], [[X(W * 0.3), Y(H * 0.5)], [X(c), Y(H * 0.5)]], [[X(W / 6 + 70), Y(32)], [X(W / 6 + 8), Y(22)]], [[X(W + 300), Y(-58)], [X(W + 250), Y(-15)]]
    ];
    return g + B.map(([at, to], i) => balloon(at, to, i + 1)).join("");
  });
}

/** A shutter from its outside face: ribs, adapter plates and magnets, the block face behind it as a hidden line. */
function shutterSvg(id: string, b: Block, w: number, h: number, len: number, ribs: number[], mags: number[], magW: number, inside: P2, title: string, no: string): string {
  return sheet(id, w, h, title, b, no, (ax, ay, aw, ah) => {
    const H = b.H, hp = adapterHeight(b), x0 = -20, x1 = len + 20, [pl, pr, pt, pb] = PAD.shutter;
    const k = Math.min((aw - pl - pr) / (x1 - x0), (ah - pt - pb) / H), ox = ax + (aw - pl - pr - (x1 - x0) * k) / 2;
    const X = (x: number) => ox + pl + (x - x0) * k, Y = (y: number) => ay + pt + (H - y) * k;
    let g = rect(X(0), Y(H), len * k, H * k, INK.steel, INK.ink, LW.thick);
    g += line([X(0), Y(H - 6)], [X(len), Y(H - 6)], LW.thin) + line([X(0), Y(6)], [X(len), Y(6)], LW.thin);
    g += rect(X(inside[0]), Y(H), (inside[1] - inside[0]) * k, H * k, "none", INK.ink, LW.mid, HIDDEN);
    for (const x of ribs) g += rect(X(x - 3), Y(H - 6), 6 * k, (H - 12) * k, INK.paper, INK.ink, LW.thin);
    for (const x of mags) g += rect(X(x - 50), Y(hp), 100 * k, hp * k, INK.tone, INK.ink, LW.thin) + rect(X(x - magW / 2), Y(MAGNET.high), magW * k, MAGNET.high * k, `url(#${id}-steel)`, INK.ink, LW.mid);
    const yb = Y(0);
    g += chainH(X, [0, ...ribs, len], yb + 14, null, { side: 1, ext: [0, ...ribs, len].map(x => [[X(x), yb + 3], [X(x), yb + 18]] as [P2, P2]) });
    g += chainH(X, [0, ...mags, len], yb + 38, null, { side: 1 });
    g += dim([X(0), yb + 62], [X(len), yb + 62], `${len} ${title.split(" —")[0].toUpperCase()}`, { side: 1 });
    g += text(X(len) + 4, yb + 14, "RIBS", "start", 9) + text(X(len) + 4, yb + 38, "MAGNETS", "start", 9);
    g += dim([ox + pl - 14, Y(0)], [ox + pl - 14, Y(H)], `${H}`, { side: 1 }) + dim([ox + pl - 36, Y(0)], [ox + pl - 36, Y(hp)], `${hp}`, { side: 1 });
    return g + dim([X(inside[0]), ay + pt - 14], [X(inside[1]), ay + pt - 14], `${inside[1] - inside[0]} BLOCK FACE (HIDDEN)`, { ext: [[[X(inside[0]), Y(H) - 3], [X(inside[0]), ay + pt - 18]], [[X(inside[1]), Y(H) - 3], [X(inside[1]), ay + pt - 18]]] });
  });
}
export function sideShutterSvg(b: Block, w: number, h: number): string {
  const m = magnets(b);
  return shutterSvg("ss", b, w, h, m.sideLen, sideRibs(b), m.sideAt.map(x => Math.round(x + OVERRUN)), MAGNET.along, [OVERRUN, OVERRUN + b.L], "Side shutter — outside face", "Drg 3 of 5");
}
export function endShutterSvg(b: Block, w: number, h: number): string {
  return shutterSvg("es", b, w, h, b.W, endRibs(b), magnets(b).endAt, MAGNET.out, [0, b.W], "End shutter — outside face", "Drg 4 of 5");
}

/** One bed laid out for a block: the moulds (magnets included) one after another, each block in its mould. */
export function bedSvg(b: Block, row: BedRow, bedL: number, bedW: number, gap: number, w: number, h: number): string {
  return sheet("bd", w, h, "Bed layout — one pour", b, "Drg 5 of 5", (ax, ay, aw, ah) => {
    const [pl, pr, pt, pb] = PAD.bed, k = Math.min((aw - pl - pr) / bedL, (ah - pt - pb) / bedW), ox = ax + (aw - pl - pr - bedL * k) / 2;
    const X = (x: number) => ox + pl + x * k, Y = (y: number) => ay + pt + y * k;
    let g = rect(X(0), Y(0), bedL * k, bedW * k, INK.bed, INK.ink, LW.thick);
    const fp = footprint(b), along = row.turn === "along", fl = along ? fp.along : fp.across, fw = along ? fp.across : fp.along;
    const bl = along ? b.L : b.W, bw = along ? b.W : b.L, used = row.lanes * fw + Math.max(0, row.lanes - 1) * gap, y0 = (bedW - used) / 2;
    const n = row.perLane;
    for (let lane = 0; lane < row.lanes; lane++) for (let i = 0; i < n; i++) {
      const x = BED_END + i * (fl + gap), y = y0 + lane * (fw + gap);
      g += rect(X(x), Y(y), fl * k, fw * k, INK.paper, INK.ink, LW.thin) + rect(X(x + (fl - bl) / 2), Y(y + (fw - bw) / 2), bl * k, bw * k, `url(#bd-conc)`, INK.ink, LW.mid);
    }
    g += line([X(-200), Y(bedW / 2)], [X(bedL + 200), Y(bedW / 2)], LW.thin, CHAIN);
    const top = ay + pt;
    if (n) {
      g += dim([X(0), top - 14], [X(BED_END), top - 14], BED_END, { ext: [[[X(0), Y(0) - 3], [X(0), top - 18]], [[X(BED_END), Y(y0) - 3], [X(BED_END), top - 18]]] });
      g += dim([X(BED_END), top - 14], [X(BED_END + n * (fl + gap) - gap), top - 14], `${n} MOULDS @ ${fl + gap} (${fl} + ${gap} GAP)`, { ext: [[[X(BED_END + n * (fl + gap) - gap), Y(y0) - 3], [X(BED_END + n * (fl + gap) - gap), top - 18]]] });
    }
    const yb = Y(bedW);
    g += dim([X(0), yb + 18], [X(bedL), yb + 18], `${bedL} BED`, { side: 1, ext: [[[X(0), yb + 3], [X(0), yb + 22]], [[X(bedL), yb + 3], [X(bedL), yb + 22]]] });
    g += text(X(0), yb + 44, `${b.id}: ${row.lanes} × ${n} = ${row.capacity} PER POUR · ${along ? "LENGTHWAYS" : "TURNED ACROSS THE BED"} · MOULD ${fp.along} × ${fp.across} WITH MAGNETS`, "start", 10.5, `letter-spacing=".04em"`);
    g += dim([ox + pl - 16, Y(0)], [ox + pl - 16, Y(bedW)], `${bedW}`, { side: 1 });
    return g;
  });
}
