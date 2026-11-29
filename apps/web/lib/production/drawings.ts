// The measured mould drawings of the /production page as SVG markup: the plan, the section across the mould, the two
// shutters from their outside faces and the bed layout. Each builder takes the block and the size of the box it is
// drawn into (px) and returns the inside of an <svg>; every string in it comes from numbers in footings.ts. Text is
// drawn at a fixed size whatever the scale, with a halo in the card's colour so it stays readable over the linework.
import { adapterHeight, bridgeLength, endRibs, magnets, sideRibs, MAGNET, OVERRUN, SHUTTER, type BedPlan, type Block } from "./footings";

type P2 = [number, number];
/** The drawings' colours on the app's dark cards. */
export const INK = { block: "#4d5866", shutter: "#8d9aae", steel: "#5d6a7e", plate: "#c3cad5", magnet: "#e07b22", bridge: "#c9a227", former: "#d1452f", red: "#e5534b", bed: "#3b4352", chair: "#f2f2f2", halo: "var(--color-panel)" };
const FONT = "font-family=\"inherit\"";
const n1 = (v: number) => Math.round(v * 10) / 10;

interface DimOpt { side?: 1 | -1; ext?: [P2, P2][] }
/** A dimension line from a to b (px) with ticks, optional extension lines, and its text beside the line. */
function dim(a: P2, b: P2, label: string | number, o: DimOpt = {}): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, t = 4;
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
  const tick = (p: P2) => `<line x1="${n1(p[0] - (ux - uy) * t * 0.7)}" y1="${n1(p[1] - (uy + ux) * t * 0.7)}" x2="${n1(p[0] + (ux - uy) * t * 0.7)}" y2="${n1(p[1] + (uy + ux) * t * 0.7)}" stroke="currentColor" stroke-width="1.4"/>`;
  let s = "";
  for (const e of o.ext ?? []) s += `<line x1="${n1(e[0][0])}" y1="${n1(e[0][1])}" x2="${n1(e[1][0])}" y2="${n1(e[1][1])}" stroke="currentColor" stroke-opacity=".45" stroke-width=".8"/>`;
  s += `<line x1="${n1(a[0] - ux * t)}" y1="${n1(a[1] - uy * t)}" x2="${n1(b[0] + ux * t)}" y2="${n1(b[1] + uy * t)}" stroke="currentColor" stroke-width="1"/>` + tick(a) + tick(b);
  const r = (ang * Math.PI) / 180, g = (o.side ?? -1) * 8, x = n1((a[0] + b[0]) / 2 - Math.sin(r) * g), y = n1((a[1] + b[1]) / 2 + Math.cos(r) * g);
  return s + `<text x="${x}" y="${y}" transform="rotate(${n1(ang)} ${x} ${y})" font-size="12" text-anchor="middle" dominant-baseline="middle" fill="currentColor" style="stroke:${INK.halo};stroke-width:3px;paint-order:stroke" ${FONT}>${label}</text>`;
}
const rect = (x: number, y: number, w: number, h: number, fill: string, more = "") => `<rect x="${n1(Math.min(x, x + w))}" y="${n1(Math.min(y, y + h))}" width="${n1(Math.abs(w))}" height="${n1(Math.abs(h))}" fill="${fill}" ${more}/>`;
const note = (x: number, y: number, text: string, anchor = "start", halo = INK.block) => `<text x="${n1(x)}" y="${n1(y)}" font-size="12" text-anchor="${anchor}" fill="currentColor" style="stroke:${halo};stroke-width:3px;paint-order:stroke" ${FONT}>${text}</text>`;
const tag = (x: number, y: number, n: number) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="9" fill="${INK.red}"/><text x="${n1(x)}" y="${n1(y + 0.5)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle" ${FONT}>${n}</text>`;
/** A chain of dimensions along a horizontal line at y, or along a vertical line at x. */
const chainH = (X: (v: number) => number, pts: number[], y: number, lab: (string | number)[] | null, o: DimOpt = {}) => pts.slice(0, -1).map((p, i) => dim([X(p), y], [X(pts[i + 1]), y], lab ? lab[i] : Math.round(pts[i + 1] - p), i === 0 ? o : { side: o.side })).join("");
const chainV = (Y: (v: number) => number, pts: number[], x: number, lab: (string | number)[], o: DimOpt = {}) => pts.slice(0, -1).map((p, i) => dim([x, Y(p)], [x, Y(pts[i + 1])], lab[i], i === 0 ? { side: o.side ?? -1, ext: o.ext } : { side: o.side ?? -1 })).join("");

/** Plan of one mould on the bed: block, shutters, magnets, anchor bridges and pin jig, with running dimensions. */
export function planSvg(b: Block, w: number, h: number): string {
  const { L, W } = b, m = magnets(b), mo = SHUTTER + MAGNET.gap, mw = MAGNET.out, far = mo + mw;   // magnets from 76 to 216 off the block
  const x0 = -240, x1 = L + 240, z0 = -240, z1 = W + 240, pl = 58, pt = 58, pr = 100, pb = 106, k = Math.min((w - pl - pr) / (x1 - x0), (h - pt - pb) / (z1 - z0));
  const X = (x: number) => pl + (x - x0) * k, Y = (z: number) => pt + (z - z0) * k;
  let g = rect(X(x0), Y(z0), (x1 - x0) * k, (z1 - z0) * k, "#8b98a6", "fill-opacity=\".12\" rx=\"3\"");
  g += rect(X(0), Y(0), L * k, W * k, INK.block);
  g += `<line x1="${n1(X(-150))}" y1="${n1(Y(W / 2))}" x2="${n1(X(L + 150))}" y2="${n1(Y(W / 2))}" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="10 4 2 4"/>`;
  g += rect(X(-OVERRUN), Y(-SHUTTER), (L + 2 * OVERRUN) * k, SHUTTER * k, INK.shutter) + rect(X(-OVERRUN), Y(W), (L + 2 * OVERRUN) * k, SHUTTER * k, INK.shutter) + rect(X(-SHUTTER), Y(0), SHUTTER * k, W * k, INK.shutter) + rect(X(L), Y(0), SHUTTER * k, W * k, INK.shutter);
  g += rect(X(-OVERRUN), Y(-6), (L + 2 * OVERRUN) * k, 6 * k, INK.steel) + rect(X(-OVERRUN), Y(W), (L + 2 * OVERRUN) * k, 6 * k, INK.steel) + rect(X(-6), Y(0), 6 * k, W * k, INK.steel) + rect(X(L), Y(0), 6 * k, W * k, INK.steel);
  for (const x of m.sideAt) g += rect(X(x - MAGNET.along / 2), Y(-far), MAGNET.along * k, mw * k, INK.magnet) + rect(X(x - MAGNET.along / 2), Y(W + mo), MAGNET.along * k, mw * k, INK.magnet);
  for (const z of m.endAt) g += rect(X(-far - 10), Y(z - 70), MAGNET.along * k, 140 * k, INK.magnet) + rect(X(L + mo), Y(z - 70), MAGNET.along * k, 140 * k, INK.magnet);
  for (const x of b.anchors) g += rect(X(x - 38), Y(-160), 76 * k, bridgeLength(b) * k, "none", `stroke="${INK.bridge}" stroke-width="2" stroke-dasharray="6 3"`) + `<circle cx="${n1(X(x))}" cy="${n1(Y(W / 2))}" r="${n1(Math.max(3, 45 * k))}" fill="${INK.former}"/>`;
  for (const p of b.pins) g += rect(X(p[0] - 25), Y(-120), 50 * k, (W + 240) * k, "none", `stroke="${INK.bridge}" stroke-width="1.5" stroke-dasharray="3 3"`) + `<circle cx="${n1(X(p[0]))}" cy="${n1(Y(p[1]))}" r="3.5" fill="currentColor"/>` + note(X(p[0]) + 8, Y(p[1]) - 8, `pin ${p[0]} from end, ${p[1]} from side`);
  // above: the inside length and the anchors
  const a0 = b.anchors[0], a1 = b.anchors[b.anchors.length - 1];
  g += dim([X(0), pt - 44], [X(L), pt - 44], `${L} inside`, { ext: [[[X(0), Y(-SHUTTER) - 4], [X(0), pt - 48]], [[X(L), Y(-SHUTTER) - 4], [X(L), pt - 48]]] });
  if (b.anchors.length > 1) g += chainH(X, [0, a0, a1, L], pt - 20, [`${a0}`, `${a1 - a0} between anchors`, `${L - a1}`], { ext: [[[X(a0), Y(-160)], [X(a0), pt - 24]], [[X(a1), Y(-160)], [X(a1), pt - 24]]] });
  // below: the magnets, the overrun, the shutter, the whole mould on the bed
  const yb = Y(z1);
  g += chainH(X, [-OVERRUN, ...m.sideAt, L + OVERRUN], yb + 16, null, { side: 1, ext: [...m.sideAt.map(x => [[X(x), Y(W + far)], [X(x), yb + 20]] as [P2, P2]), [[X(-OVERRUN), Y(W + SHUTTER)], [X(-OVERRUN), yb + 20]], [[X(L + OVERRUN), Y(W + SHUTTER)], [X(L + OVERRUN), yb + 20]]] });
  g += chainH(X, [-OVERRUN, 0, L, L + OVERRUN], yb + 40, [`${OVERRUN}`, `${L} inside`, `${OVERRUN}`], { side: 1 });
  g += dim([X(-OVERRUN), yb + 64], [X(L + OVERRUN), yb + 64], `${m.sideLen} side shutter · ${m.perSide} magnets per side`, { side: 1 });
  g += dim([X(-far - 10), yb + 88], [X(L + far + 10), yb + 88], `${L + 2 * (far + 10)} overall on the bed`, { side: 1, ext: [[[X(-far - 10), Y(W / 2)], [X(-far - 10), yb + 92]], [[X(L + far + 10), Y(W / 2)], [X(L + far + 10), yb + 92]]] });
  // right: the centreline, the shutters, the whole width
  const xr = X(x1);
  g += chainV(Y, [0, W / 2, W], xr + 14, [`${W / 2}`, `${W / 2}`], { ext: [[[X(L + SHUTTER), Y(0)], [xr + 18, Y(0)]], [[X(L + SHUTTER), Y(W)], [xr + 18, Y(W)]], [[X(a1 ?? L), Y(W / 2)], [xr + 18, Y(W / 2)]]] });
  g += dim([xr + 40, Y(-SHUTTER)], [xr + 40, Y(W + SHUTTER)], `${W + 2 * SHUTTER} shutters`, { side: -1, ext: [[[X(L + OVERRUN), Y(-SHUTTER)], [xr + 44, Y(-SHUTTER)]], [[X(L + OVERRUN), Y(W + SHUTTER)], [xr + 44, Y(W + SHUTTER)]]] });
  g += dim([xr + 66, Y(-far)], [xr + 66, Y(W + far)], `${W + 2 * far} overall`, { side: -1, ext: [[[X(L + OVERRUN), Y(-far)], [xr + 70, Y(-far)]], [[X(L + OVERRUN), Y(W + far)], [xr + 70, Y(W + far)]]] });
  // left: the end magnets
  const zs = [0, ...m.endAt, W];
  g += chainV(Y, zs, pl - 22, zs.slice(1).map((z, i) => Math.round(z - zs[i])), { side: 1, ext: m.endAt.map(z => [[X(-far - 10), Y(z)], [pl - 18, Y(z)]] as [P2, P2]) });
  return g + note(X(L / 2), Y(W / 2) - 8, "A–A ↓", "middle");
}

/** The numbered parts of the section, in the order of its tags. */
export const SECTION_KEY = [
  "Face plate 6 mm, inside face to the chalk line", "Rib 60 × 6 at 400 (the side view of each rib)", "Top and bottom flange 60 × 6", "Magnet 150 × 140 × 85, 1,350–1,800 kg",
  "Adapter plate 100 wide + 16 mm brace to the rib", "Anchor bridge, RHS 75 × 50, clamp plates 120 × 90 × 12", "2.5 t recess former and Swift anchor", "Cage: lig 50 in from every face", "50 mm chair", "Steel casting bed"
];
/** Section across the mould at an anchor: bed, shutters, magnets and adapters, the cage's lig on chairs, the bridge. */
export function sectionSvg(b: Block, w: number, h: number): string {
  const { W, H } = b, c = b.cover, hp = adapterHeight(b), mo = SHUTTER + MAGNET.gap, far = mo + MAGNET.out, bl = bridgeLength(b), lap = (bl - W) / 2;
  const z0 = -250, z1 = W + 250, y0 = -35, y1 = H + 80, pl = 72, pr = 96, pt = 36, pb = 70, k = Math.min((w - pl - pr) / (z1 - z0), (h - pt - pb) / (y1 - y0));
  const X = (z: number) => pl + (z - z0) * k, Y = (y: number) => pt + (y1 - y) * k;
  let g = rect(X(z0), Y(0), (z1 - z0) * k, 30 * k, INK.bed);
  g += rect(X(0), Y(H), W * k, H * k, INK.block);
  g += rect(X(c), Y(H - c), (W - 2 * c) * k, (H - 2 * c) * k, "none", `stroke="${INK.red}" stroke-width="2.2" rx="4"`);
  for (const z of endRibs(b)) g += `<path d="M${n1(X(z - 22))} ${n1(Y(0))}L${n1(X(z))} ${n1(Y(50))}L${n1(X(z + 22))} ${n1(Y(0))}Z" fill="${INK.chair}" stroke="currentColor" stroke-opacity=".4"/>`;
  for (const [base, s] of [[0, -1], [W, 1]] as P2[]) {
    const z = (a: number) => base + s * a;
    const R = (a1: number, a2: number, v0: number, v1: number, fill: string, more = "") => rect(X(Math.min(z(a1), z(a2))), Y(v1), Math.abs(z(a2) - z(a1)) * k, (v1 - v0) * k, fill, more);
    g += R(6, SHUTTER, 0, H, INK.plate, `stroke="${INK.steel}" stroke-width=".6"`) + R(0, 6, 0, H, INK.steel) + R(6, SHUTTER, H - 6, H, INK.steel) + R(6, SHUTTER, 0, 6, INK.steel);
    g += R(mo, far, 0, MAGNET.high, INK.magnet) + R(120, 180, MAGNET.high, MAGNET.high + 20, "#20242c") + R(SHUTTER, SHUTTER + 8, 0, hp, INK.steel);
    g += `<line x1="${n1(X(z(170)))}" y1="${n1(Y(MAGNET.high))}" x2="${n1(X(z(72)))}" y2="${n1(Y(hp))}" stroke="${INK.steel}" stroke-width="3"/>`;
  }
  g += rect(X(-lap), Y(H + 50), bl * k, 50 * k, INK.bridge) + rect(X(-122), Y(H + 60), 24 * k, 120 * k, INK.bridge) + rect(X(W + 98), Y(H + 60), 24 * k, 120 * k, INK.bridge);
  g += `<path d="M${n1(X(W / 2 - 45))} ${n1(Y(H))} A ${n1(45 * k)} ${n1(45 * k)} 0 0 0 ${n1(X(W / 2 + 45))} ${n1(Y(H))} Z" fill="${INK.former}"/><line x1="${n1(X(W / 2))}" y1="${n1(Y(H - 40))}" x2="${n1(X(W / 2))}" y2="${n1(Y(H - 125))}" stroke="#aab3bd" stroke-width="${n1(Math.max(2, 14 * k))}"/>`;
  // below: magnet, gap and shutter, inside, and the whole width
  const yb = Y(-30), across = [-far, -mo, 0, W, W + mo, W + far];
  g += chainH(X, across, yb + 16, [`${MAGNET.out}`, `${mo}`, `${W} inside`, `${mo}`, `${MAGNET.out}`], { side: 1, ext: across.map(z => [[X(z), Y(0)], [X(z), yb + 20]] as [P2, P2]) });
  g += dim([X(-far), yb + 40], [X(W + far), yb + 40], `${W + 2 * far} overall`, { side: 1 });
  // above: the bridge
  g += dim([X(-lap), Y(H + 50) - 16], [X(W + lap), Y(H + 50) - 16], `${bl} anchor bridge`, { ext: [[[X(-lap), Y(H + 50)], [X(-lap), Y(H + 50) - 20]], [[X(W + lap), Y(H + 50)], [X(W + lap), Y(H + 50) - 20]]] });
  // right: cover, lig, cover; the shutter; the bridge
  const xr = X(z1);
  g += chainV(Y, [0, c, H - c, H], xr + 14, [`${c}`, `${H - 2 * c} lig`, `${c}`], { ext: [[[X(W + far), Y(0)], [xr + 18, Y(0)]], [[X(W), Y(c)], [xr + 18, Y(c)]], [[X(W), Y(H - c)], [xr + 18, Y(H - c)]], [[X(W + SHUTTER), Y(H)], [xr + 18, Y(H)]]] });
  g += dim([xr + 42, Y(0)], [xr + 42, Y(H)], `${H} shutter`, { side: -1 });
  g += dim([xr + 66, Y(H)], [xr + 66, Y(H + 50)], "50", { side: -1, ext: [[[X(W + lap), Y(H + 50)], [xr + 70, Y(H + 50)]]] });
  // left: the magnet and the adapter
  g += dim([pl - 14, Y(0)], [pl - 14, Y(MAGNET.high)], `${MAGNET.high}`, { side: 1, ext: [[[X(-far), Y(MAGNET.high)], [pl - 10, Y(MAGNET.high)]]] });
  g += dim([pl - 40, Y(0)], [pl - 40, Y(hp)], `${hp} adapter`, { side: 1, ext: [[[X(-74), Y(hp)], [pl - 36, Y(hp)]]] });
  // inside: cover at the sides, the anchor, the former
  g += dim([X(0), Y(H * 0.82)], [X(c), Y(H * 0.82)], `${c}`, { side: -1 }) + dim([X(W - c), Y(H * 0.82)], [X(W), Y(H * 0.82)], `${c}`, { side: -1 });
  g += dim([X(W / 2 + 110), Y(H)], [X(W / 2 + 110), Y(H - 125)], "125 anchor", { side: -1, ext: [[[X(W / 2 + 7), Y(H - 125)], [X(W / 2 + 114), Y(H - 125)]]] });
  g += note(X(W / 2 - 50), Y(H) + 14, "Ø90 recess former", "end");
  const tags: [number, number][] = [[X(-3), Y(H * 0.3)], [X(-36), Y(H * 0.55)], [X(-36), Y(H - 3) - 12], [X(-146), Y(42)], [X(-110), Y(hp * 0.7)], [X(W / 2 + 250), Y(H + 25)], [X(W / 2), Y(H - 55)], [X(c), Y(H * 0.7)], [X(W / 6) + 16, Y(25)], [X(W + 150), Y(-15)]];
  return g + tags.map((t, i) => tag(t[0], t[1], i + 1)).join("");
}

/** A shutter from its outside face: ribs, adapter plates and magnets, with the block face behind it dashed. */
function shutterSvg(w: number, h: number, len: number, H: number, ribs: number[], mags: number[], magW: number, hp: number, inside: P2, title: string): string {
  const x0 = -20, x1 = len + 20, pl = 52, pr = 26, pt = 40, pb = 96, k = Math.min((w - pl - pr) / (x1 - x0), (h - pt - pb) / (H + 120));
  const X = (x: number) => pl + (x - x0) * k, Y = (y: number) => pt + (H - y) * k;
  let g = rect(X(0), Y(H), len * k, H * k, INK.shutter) + rect(X(0), Y(H), len * k, 6 * k, INK.steel) + rect(X(0), Y(6), len * k, 6 * k, INK.steel);
  g += rect(X(inside[0]), Y(H), (inside[1] - inside[0]) * k, H * k, "none", "stroke=\"currentColor\" stroke-opacity=\".55\" stroke-dasharray=\"6 4\"");
  for (const x of ribs) g += rect(X(x - 3), Y(H), Math.max(1.5, 6 * k), H * k, INK.steel);
  for (const x of mags) g += rect(X(x - 50), Y(hp), 100 * k, hp * k, "#6f7c90") + rect(X(x - magW / 2), Y(MAGNET.high), magW * k, MAGNET.high * k, INK.magnet);
  const yb = Y(0);
  g += chainH(X, [0, ...ribs, len], yb + 16, null, { side: 1, ext: [0, ...ribs, len].map(x => [[X(x), yb], [X(x), yb + 20]] as [P2, P2]) });
  g += chainH(X, [0, ...mags, len], yb + 40, null, { side: 1 });
  g += dim([X(0), yb + 64], [X(len), yb + 64], `${len} ${title}`, { side: 1 });
  g += dim([pl - 14, Y(0)], [pl - 14, Y(H)], `${H}`, { side: 1 }) + dim([pl - 36, Y(0)], [pl - 36, Y(hp)], `${hp}`, { side: 1 });
  return g + dim([X(inside[0]), pt - 16], [X(inside[1]), pt - 16], `${inside[1] - inside[0]} block face`, { ext: [[[X(inside[0]), Y(H)], [X(inside[0]), pt - 20]], [[X(inside[1]), Y(H)], [X(inside[1]), pt - 20]]] });
}
export function sideShutterSvg(b: Block, w: number, h: number): string {
  const m = magnets(b);
  return shutterSvg(w, h, m.sideLen, b.H, sideRibs(b), m.sideAt.map(x => Math.round(x + OVERRUN)), MAGNET.along, adapterHeight(b), [OVERRUN, OVERRUN + b.L], "side shutter");
}
export function endShutterSvg(b: Block, w: number, h: number): string {
  return shutterSvg(w, h, b.W, b.H, endRibs(b), magnets(b).endAt, MAGNET.out, adapterHeight(b), [0, b.W], "end shutter");
}

/** One bed laid out for a block: the lanes, their shutters and dividers, the blocks. */
export function bedSvg(b: Block, plan: BedPlan, bedL: number, bedW: number, w: number, h: number): string {
  const along = plan.rows.find(r => r.id === b.id)?.along ?? 0, k = Math.min((w - 40) / bedL, (h - 50) / bedW), ox = 20, oy = 30;
  let g = rect(ox, oy, bedL * k, bedW * k, INK.bed, "rx=\"3\"");
  for (let lane = 0; lane < plan.lanes; lane++) {
    const y = 250 + lane * (b.W + 400);
    if (along) g += rect(ox + 230 * k, oy + (y - 20) * k, (along * (b.L + 20) + 20) * k, (b.W + 40) * k, INK.shutter);
    for (let i = 0; i < along; i++) g += rect(ox + (250 + i * (b.L + 20)) * k, oy + y * k, b.L * k, b.W * k, "#c9ced6");
  }
  return g + `<text x="${ox}" y="18" font-size="13" fill="currentColor" ${FONT}>${(bedL / 1000).toFixed(1)} × ${(bedW / 1000).toFixed(1)} m bed · ${b.id}: ${plan.lanes} × ${along} = ${plan.lanes * along} per pour</text>`;
}
