// The precast production plan for the sample footing blocks F1–F3 (the /production page): how one block is cast on a
// steel bed, step by step, the mould kit and its steel, an indicative magnet check, the concrete, and how many pours
// the order takes. The cage in each block is the engine's (CAGE_EXAMPLES, built by buildModel): its size, bars,
// kilograms, lig positions, anchors and pins are read from the model, never restated here. What is the job's, not the
// cage's (what each block carries, how many are wanted), and the mould's make-up are this file's.
//
// Mould and magnet figures are indicative (the page says so): full liquid pressure at 25 kN/m³, push-button magnets
// of the 1,350–1,800 kg class, steel on steel friction 0.2. The mould is temporary works for the supplier and the
// engineer to confirm. Pure: no DOM, no three.js; the 3D scene and the drawings read from here.
import { buildModel, CAGE_EXAMPLES } from "@xstruc/engine";

export type BlockId = keyof typeof CAGE_EXAMPLES;
export const BLOCK_IDS = Object.keys(CAGE_EXAMPLES) as BlockId[];
export type P3 = [number, number, number];

/** The job's side of each block: what stands on it and how many are wanted (300 in all). */
const JOB: Record<BlockId, { use: string; qty: number }> = {
  F1: { use: "generator, backup generator and syncon", qty: 228 },
  F2: { use: "transformer", qty: 64 },
  F3: { use: "earthing transformer", qty: 8 }
};

export interface Block {
  id: BlockId;
  use: string;
  qty: number;
  /** The block, which is the inside of the mould: length, width and depth in mm. */
  L: number; W: number; H: number;
  cover: number;
  /** The cage from the engine: pieces, kilograms, where the lig sets and the bars across sit. */
  pieces: number; kg: number;
  ligX: number[];
  across: number[];
  /** Lift anchors (distances from one end, on the width centreline) and locator pins [from the end, from the side]. */
  anchors: number[];
  pins: [number, number][];
  /** The cage as the 3D view draws it: each bar's centreline (x along, y across, z up) and the cast-in pieces. */
  bars: { layer: string; r: number; path: P3[] }[];
  parts: { a: P3; b: P3; r: number }[];
  colors: Record<string, string>;
}

const cache = new Map<BlockId, Block>();
/** A block with its cage read from the engine's model of the sample cage. */
export function block(id: BlockId): Block {
  const hit = cache.get(id);
  if (hit) return hit;
  const cfg = CAGE_EXAMPLES[id], m = buildModel(cfg);
  const cage = m.cage as { ligX: number[]; across: { bottom: number[] } };
  const b: Block = {
    id, ...JOB[id], L: cfg.length, W: cfg.width, H: cfg.depth, cover: cfg.cover,
    pieces: m.bars.filter(x => !x.existing).length, kg: m.kg,
    ligX: cage.ligX.map(Math.round), across: cage.across.bottom,
    anchors: cfg.anchors ? cfg.anchors.at : [], pins: cfg.pins ? cfg.pins.at.map(p => [p[0], p[1]] as [number, number]) : [],
    bars: m.bars.filter(x => !x.existing).map(x => ({ layer: String(x.layer), r: x.size / 2, path: (x.path ?? x.pts) as P3[] })),
    parts: ((m.castinParts as { a: P3; b: P3; r: number }[] | undefined) ?? []).map(p => ({ a: p.a, b: p.b, r: p.r })),
    colors: Object.fromEntries(m.LAYERS.map(l => [String(l.id), l.css ?? "#9aa7b4"]))
  };
  cache.set(id, b);
  return b;
}

// ---- concrete
export const STEEL_KG_M3 = 7850;       // the cage's steel taken out of the mould's volume
export const CONCRETE_T_M3 = 2.45;     // reinforced concrete, for the lifting mass
export const LIFT_MPA = 25;
/** The inside of the mould in m³. */
export const gross = (b: Block) => (b.L * b.W * b.H) / 1e9;
/** Net of the cage steel. */
export const net = (b: Block) => gross(b) - b.kg / STEEL_KG_M3;
/** What to order for one block: net plus 5 % for spillage and the cylinders. */
export const order = (b: Block) => net(b) * 1.05;
export const mass = (b: Block) => gross(b) * CONCRETE_T_M3;

// ---- the mould
/** Past each end of the block, the side shutters run on by this much; the end shutters sit between them. */
export const OVERRUN = 80;
/** The shutter's depth from its face plate to the back of its flanges, and a magnet's footprint and height. */
export const SHUTTER = 66, MAGNET = { along: 150, out: 140, high: 85, gap: 10 };
export interface Magnets { sideLen: number; spacing: number; perSide: number; perEnd: number; total: number; sideAt: number[]; endAt: number[] }
/** The magnet layout: about 600 centres on a shallow block, 500 on a deep one; two or three an end. */
export function magnets(b: Block): Magnets {
  const sideLen = b.L + 2 * OVERRUN, spacing = b.H > 400 ? 500 : 600;
  const perSide = Math.ceil(sideLen / spacing), perEnd = b.H > 400 ? 3 : 2, pitch = sideLen / perSide;
  return {
    sideLen, spacing, perSide, perEnd, total: 2 * perSide + 2 * perEnd,
    sideAt: Array.from({ length: perSide }, (_, i) => -OVERRUN + pitch * (i + 0.5)),            // along the block, from its end
    endAt: perEnd === 3 ? [b.W / 6, b.W / 2, (5 * b.W) / 6] : [b.W / 4, (3 * b.W) / 4]          // across the block
  };
}
/** How high the magnet adapter plate runs up the back of a shutter. */
export const adapterHeight = (b: Block) => Math.round(Math.min(b.H * 0.65, 330));
/** Ribs along a side shutter at 400, measured from the shutter's end; three on an end shutter. */
export function sideRibs(b: Block): number[] { const out: number[] = []; for (let x = 40; x <= b.L + 2 * OVERRUN - 40; x += 400) out.push(x); return out; }
export const endRibs = (b: Block) => [b.W / 6, b.W / 2, (5 * b.W) / 6];
/** The anchor bridge spans the shutters and laps past them. */
export const bridgeLength = (b: Block) => b.W + 320;
/** The lig sets with chairs under them: about a 1 m grid along the block. */
export function chairsAt(b: Block): number[] {
  const n = Math.max(2, Math.ceil((b.L - 100) / 1000) + 1), xs: number[] = [];
  for (let i = 0; i < n; i++) { const want = 100 + (i / (n - 1)) * (b.L - 200); xs.push(b.ligX.reduce((a, c) => (Math.abs(c - want) < Math.abs(a - want) ? c : a))); }
  return [...new Set(xs)];
}
/** The hook height a two-leg sling needs over the block's top for 60° at the hook (30° each leg off vertical). */
export const hookHeight = (b: Block) => (b.anchors.length > 1 ? (b.anchors[b.anchors.length - 1] - b.anchors[0]) / 2 : 0) / Math.tan(Math.PI / 6);

export interface KitRow { item: string; qty: string; build: string }
export function kit(b: Block): KitRow[] {
  const m = magnets(b);
  return [
    { item: "Side shutters", qty: "2", build: `${m.sideLen} long × ${b.H} high. 6 mm steel face plate, 60 mm top flange, ribs at 400. Bottom edge machined straight.` },
    { item: "End shutters", qty: "2", build: `${b.W} long × ${b.H} high, same build, sit between the side shutters.` },
    { item: "Shuttering magnets + adapters", qty: String(m.total), build: `${m.perSide} per side at about ${m.spacing} centres, ${m.perEnd} per end. Push-button, 1,350–1,800 kg class, adapter bracket bolted to the shutter ribs.` },
    { item: "Anchor bridges", qty: String(b.anchors.length), build: `RHS 75 × 50 × ${bridgeLength(b)} long, magnetic holding plate for the 2.5 t recess former, clamps onto the shutter flanges and ties the tops together.` },
    { item: "Recess formers, 2.5 t", qty: String(b.anchors.length), build: "Reusable, to suit the 2.5 t Swift anchor (2FA090H)." },
    ...(b.pins.length ? [{ item: "Locator pin jig", qty: "1", build: "Flat bar across the shutter tops with R16 holes at the pin positions." }] : []),
    { item: "50 mm chairs", qty: String(chairsAt(b).length * 3), build: "Under the bottom of the ligs, about a 1 m grid." },
    { item: "50 mm wheel spacers", qty: String(b.H > 400 ? 6 : 8), build: "On the side and end lig legs." },
    { item: "Corner seal and release", qty: "", build: "Foam strip or tape at the corners; water-based release agent." }
  ];
}

export interface MagnetCheck { pressure: number; push: number; base: number; tied: boolean; each: number; perM: number; factor: number; endLoad: number; endHold: number; rows: [string, string][] }
/** Will the magnets hold the shutters against wet concrete? Indicative, per metre of side shutter. */
export function magnetCheck(b: Block): MagnetCheck {
  const m = magnets(b);
  const pressure = (25 * b.H) / 1000;                       // kPa at the base, full liquid head
  const push = (0.5 * pressure * b.H) / 1000;               // kN per metre of shutter
  const tied = b.H > 400;                                   // a deep shutter: the bridges tie the tops and take a third
  const base = tied ? (push * 2) / 3 : push;
  const each = 13.5 * 0.2;                                  // 1,350 kg magnet × 0.2 sliding
  const perM = (1000 / m.spacing) * each;
  const endLoad = (base * b.W) / 1000, endHold = m.perEnd * each;
  return {
    pressure, push, base, tied, each, perM, factor: perM / base, endLoad, endHold,
    rows: [
      ["Concrete pressure at the base", `${pressure.toFixed(1)} kPa`],
      ["Push on each side shutter", `${push.toFixed(2)} kN per metre`],
      [tied ? "Taken at the base (bridge ties take the top third)" : "Taken at the base", `${base.toFixed(2)} kN/m`],
      ["Magnet sliding resistance (1,350 kg × 0.2)", `≈ ${each.toFixed(1)} kN each`],
      [`Magnets at ${m.spacing} centres give`, `${perM.toFixed(1)} kN/m · ${(perM / base).toFixed(1)}× the load`],
      [`End shutter: load vs ${m.perEnd} magnets`, `${endLoad.toFixed(1)} vs ${endHold.toFixed(1)} kN`]
    ]
  };
}

export interface CutRow { part: string; qty: number; size: string; kgEach: number }
export interface CutList { rows: CutRow[]; total: number; sideKg: number; endKg: number }
/** The steel to cut for one mould. Plate and flat at 7.85 kg per litre; RHS 75 × 50 × 3 at about 5.6 kg/m. */
export function cutList(b: Block): CutList {
  const m = magnets(b), hp = adapterHeight(b), H = b.H, nr = sideRibs(b).length;
  const wt = (a: number, c: number, t: number) => a * c * t * 7.85e-6;
  const brace = Math.round(Math.hypot(98, hp - MAGNET.high)), bl = bridgeLength(b);
  const rows: CutRow[] = [
    { part: "Side shutter face plate", qty: 2, size: `${m.sideLen} × ${H} × 6 plate`, kgEach: wt(m.sideLen, H, 6) },
    { part: "Side top + bottom flanges", qty: 4, size: `${m.sideLen} × 60 × 6 flat`, kgEach: wt(m.sideLen, 60, 6) },
    { part: "Side ribs", qty: 2 * nr, size: `${H - 12} × 60 × 6 flat, ${nr} per side at 400`, kgEach: wt(H - 12, 60, 6) },
    { part: "End shutter face plate", qty: 2, size: `${b.W} × ${H} × 6 plate`, kgEach: wt(b.W, H, 6) },
    { part: "End top flange", qty: 2, size: `${b.W} × 60 × 6 flat`, kgEach: wt(b.W, 60, 6) },
    { part: "End ribs", qty: 6, size: `${H - 6} × 60 × 6 flat, 3 per end`, kgEach: wt(H - 6, 60, 6) },
    { part: "Magnet adapter plates", qty: m.total, size: `100 × ${hp} × 6 plate`, kgEach: wt(100, hp, 6) },
    { part: "Adapter braces", qty: 2 * m.perSide, size: `16 round bar × ${brace}`, kgEach: (1.58 * brace) / 1000 },
    { part: "Anchor bridges", qty: b.anchors.length, size: `RHS 75 × 50 × 3 × ${bl}`, kgEach: (5.6 * bl) / 1000 },
    { part: "Bridge clamp plates", qty: 2 * b.anchors.length, size: "120 × 90 × 12 plate", kgEach: wt(120, 90, 12) },
    ...(b.pins.length ? [{ part: "Locator pin jig", qty: 1, size: `50 × 12 flat × ${b.W + 240}, R16 holes at the pin positions`, kgEach: wt(b.W + 240, 50, 12) }] : [])
  ];
  return {
    rows, total: rows.reduce((s, r) => s + r.qty * r.kgEach, 0),
    sideKg: wt(m.sideLen, H, 6) + 2 * wt(m.sideLen, 60, 6) + nr * wt(H - 12, 60, 6),
    endKg: wt(b.W, H, 6) + wt(b.W, 60, 6) + 3 * wt(H - 6, 60, 6)
  };
}

// ---- the bed planner
/** A bed: its size in metres, how many beds, days per pour, the working gap between moulds in mm, and the moulds
 *  made of each block (none given: as many as fill the bed). */
export interface BedInput { length: number; width: number; beds: number; cycle: number; gap: number; moulds?: Partial<Record<BlockId, number>> }
/** XReo's casting bed (Baji, 2026-11-30): one steel bed 36 × 2.4 m. */
export const BED_DEFAULT: BedInput = { length: 36, width: 2.4, beds: 1, cycle: 3, gap: 100 };
/** Clear to the bed's ends (stop-ends, access) and to its long edges, mm. */
export const BED_END = 250, BED_EDGE = 100;
/** One mould as it stands on the bed, magnets included: along the block and across it (mm). */
export function footprint(b: Block): { along: number; across: number } {
  const far = SHUTTER + MAGNET.gap + MAGNET.out;
  return { along: b.L + 2 * (far + 10), across: b.W + 2 * far };
}
export interface BedRow {
  id: BlockId; qty: number;
  /** "along": the block's length along the bed; "across": turned, its length across the bed. */
  turn: "along" | "across";
  /** Moulds side by side across the bed, moulds one after another along it, what the beds hold, and so the blocks a
   *  pour (what the beds hold, or the moulds there are if fewer). */
  lanes: number; perLane: number; capacity: number; perPour: number;
  /** The mould's length along the bed with its gap (its pitch) and its width across. */
  pitch: number; across: number;
}
export interface Pour { n: number; to: number; items: { id: BlockId; count: number }[]; m3: number }
export interface BedPlan { rows: BedRow[]; pours: Pour[]; qty: number; pourCount: number; days: number; weeks: number; orderAll: number; netAll: number; moulds: { id: BlockId; count: number; magnets: number }[] }
/** How a block's moulds fill one bed, with its length along the bed or turned across: whichever holds more. */
export function bedRow(b: Block, input: BedInput): BedRow {
  const bedL = input.length * 1000, bedW = input.width * 1000, g = Math.max(0, input.gap), f = footprint(b), beds = Math.max(1, Math.round(input.beds));
  const fit = (along: number, across: number) => {
    const lanes = Math.max(0, Math.floor((bedW - 2 * BED_EDGE + g) / (across + g))), perLane = Math.max(0, Math.floor((bedL - 2 * BED_END + g) / (along + g)));
    return { lanes, perLane, capacity: lanes * perLane * beds, pitch: along + g, across };
  };
  const a = fit(f.along, f.across), c = fit(f.across, f.along), best = c.capacity > a.capacity ? c : a;
  const have = input.moulds?.[b.id], perPour = have != null && have >= 0 ? Math.min(best.capacity, Math.floor(have)) : best.capacity;
  return { id: b.id, qty: b.qty, turn: best === c ? "across" : "along", ...best, perPour };
}
/**
 * The whole order poured bed by bed, in block order (F1, then F2, then F3). A pour fills the bed with one block type;
 * when a type runs out part way, the next type fills the rest of that pour, each block taking its share of the bed
 * (1 / what the bed holds of it), up to the moulds there are. Consecutive pours with the same contents are grouped.
 */
export function planBeds(input: BedInput, blocks: Block[] = BLOCK_IDS.map(block)): BedPlan {
  const rows = blocks.map(b => bedRow(b, input));
  const left = blocks.map(b => b.qty), pours: Pour[] = [];
  const moulds = new Map<BlockId, number>();
  let i = 0;
  while (i < blocks.length) {
    if (!left[i] || !rows[i].perPour) { i++; continue; }
    let room = 1;
    const items: { id: BlockId; count: number }[] = [];
    for (let j = i; j < blocks.length && room > 1e-9; j++) {
      if (!left[j] || !rows[j].perPour) continue;
      const count = Math.min(left[j], rows[j].perPour, Math.floor(room * rows[j].capacity + 1e-9));
      if (!count) break;
      items.push({ id: blocks[j].id, count }); left[j] -= count; room -= count / rows[j].capacity;
      moulds.set(blocks[j].id, Math.max(moulds.get(blocks[j].id) ?? 0, count));
      if (left[j]) break;
    }
    const m3 = items.reduce((s, it) => s + it.count * order(blocks.find(b => b.id === it.id)!), 0), prev = pours[pours.length - 1];
    if (prev && JSON.stringify(prev.items) === JSON.stringify(items)) prev.to++;
    else pours.push({ n: (prev?.to ?? 0) + 1, to: (prev?.to ?? 0) + 1, items, m3 });
  }
  const pourCount = pours.length ? pours[pours.length - 1].to : 0, days = pourCount * input.cycle;
  return {
    rows, pours, qty: blocks.reduce((s, b) => s + b.qty, 0), pourCount, days, weeks: days / 6,
    orderAll: blocks.reduce((s, b) => s + order(b) * b.qty, 0), netAll: blocks.reduce((s, b) => s + net(b) * b.qty, 0),
    moulds: blocks.filter(b => moulds.has(b.id)).map(b => ({ id: b.id, count: moulds.get(b.id)!, magnets: moulds.get(b.id)! * magnets(b).total }))
  };
}

// ---- the steps
/** What the 3D view shows on a step. */
export interface Show { rel?: boolean; mark?: boolean; sides?: boolean; ends?: boolean; cage?: boolean; bridge?: boolean; poly?: boolean; strip?: boolean; rig?: boolean; conc?: "pour" | "full"; lift?: "hover" | "up" }
export interface Step { title: string; show: Show; hold?: boolean; todo: string[]; check: string[]; kit: string }
const SET: Show = { rel: true, mark: true, sides: true, ends: true };
export const STEPS: Step[] = [
  { title: "Clean the bed and apply release", show: { rel: true },
    todo: ["Scrape and wipe the steel bed; no old concrete or grit.", "Spray a thin coat of water-based release on the block footprint and the shutter faces.", "Keep release off the strips where the magnets sit."],
    check: ["Bed clean and flat", "No pools of release"], kit: "Scraper, broom, release sprayer" },
  { title: "Mark out the block", show: { rel: true, mark: true },
    todo: ["Chalk the outline (length × {W}) from a square corner.", "Chalk both centrelines; they set the anchors and pins later."],
    check: ["Diagonals equal", "Outline matches the block size"], kit: "Tape, chalk line, square" },
  { title: "Set the side shutters and lock the magnets", show: { rel: true, mark: true, sides: true },
    todo: ["Stand both side shutters with the inside face on the chalk line.", "Hook the magnet adapters onto the shutter backs at the spacing in the kit list.", "Tap into place with a rubber mallet, then push each magnet button down."],
    check: ["{W} inside at both ends and the middle", "Shutters plumb"], kit: "Side shutters, magnets + adapters, rubber mallet" },
  { title: "Set the end shutters", show: SET,
    todo: ["Drop the end shutters between the side shutters and lock their magnets.", "Seal the four corners so grout can't leak."],
    check: ["Length right on both sides", "Diagonals equal, corners tight"], kit: "End shutters, magnets, corner seal" },
  { title: "Fit chairs and spacers to the cage", show: { ...SET, cage: true, lift: "hover" },
    todo: ["Clip 50 mm chairs under the bottom of the ligs on about a 1 m grid.", "Clip 50 mm wheel spacers on the side and end ligs.", "Check the cage against the bar schedule before it goes in."],
    check: ["Bar marks and count match the schedule", "Cage square and fully tied"], kit: "50 chairs, 50 wheel spacers, crane or forklift" },
  { title: "Lower the cage into the mould", show: { ...SET, cage: true },
    todo: ["Lift the cage level and lower it onto the chairs.", "Centre it so the spacers touch the shutters all round."],
    check: ["50 cover on every face", "No bar touching a shutter"], kit: "Crane, two-leg sling" },
  { title: "Set the anchors and pins from a bridge", show: { ...SET, cage: true, bridge: true },
    todo: ["Fit each 2.5 t Swift anchor into its recess former.", "Hang the former from the anchor bridge and clamp the bridge across the shutter tops at 300 from each end, on the centreline.", "Drop the locator pins through the pin jig. Fix the earthing lug as detailed."],
    check: ["Anchors 300 min from the ends, centred, flush with the top", "Middle top bar clear of the anchor; pins 50 clear of reo"], kit: "Anchor bridges, recess formers, pin jig, anchors, pins" },
  { title: "Pre-pour check — hold point", show: { ...SET, cage: true, bridge: true }, hold: true,
    todo: ["Run the QA checklist: mould, cage, cover, cast-ins.", "Take photos. Sign off in the QA app before any concrete is ordered to the bed."],
    check: ["Everything signed", "Nothing loose in the mould"], kit: "QA app, tape, camera" },
  { title: "Pour and vibrate", show: { ...SET, cage: true, bridge: true, conc: "pour" },
    todo: ["Order {ORDER} m³ per block ({NET} m³ net inside the mould + 5%). Check the docket: N32 minimum, slump 80 ±15. Take test cylinders.", "Place in layers about 300 deep, vibrating each layer with a poker.", "Keep the poker off the cage, anchors and shutters. Watch the shutters for movement."],
    check: ["Slump in range, cylinders taken", "No honeycombing at the edges"], kit: "Concrete, poker vibrator, cylinder moulds" },
  { title: "Screed, finish and cure", show: { ...SET, cage: true, bridge: true, conc: "full", poly: true },
    todo: ["Screed off the shutter tops and float the surface.", "Leave the bridges in until the concrete has set, then remove and touch up around the formers.", "Mark the block ID and date. Cover with poly and keep moist."],
    check: ["Top level, anchors flush", "Block ID marked"], kit: "Screed, float, poly sheet" },
  { title: "Strip the mould", show: { cage: true, conc: "full", strip: true },
    todo: ["Pull each magnet release lever and lift the magnets off.", "Remove the end and side shutters, then the recess formers.", "Clean the shutters and magnets straight away."],
    check: ["Clean edges, no honeycombing", "Recesses clear for the clutches"], kit: "Magnet release lever, plastic brush" },
  { title: "Lift at 25 MPa and store", show: { cage: true, conc: "full", strip: true, rig: true, lift: "up" },
    todo: ["Lift only when the cylinders show 25 MPa or more.", "Attach two 2.5 t Swift lift clutches; sling angle 60° max.", "Set the block on timber bearers, keep curing, tag it for delivery."],
    check: ["Cylinder result recorded", "Block checked and photographed"], kit: "2.5 t clutches, slings, bearers" }
];
export const LIFT_STEP = STEPS.length - 1;
/** The inspection and test plan: each step's point (H: hold, no further work until signed; R: checked and recorded)
 *  and the record that shows it was done. The lift is held too: no lift before the cylinders reach the strength. */
export const ITP: { point: "H" | "R"; record: string }[] = [
  { point: "R", record: "Daily bed check" }, { point: "R", record: "Set-out check" }, { point: "R", record: "Mould check" }, { point: "R", record: "Mould check" },
  { point: "R", record: "Cage check against the bar schedule" }, { point: "R", record: "Cover check" }, { point: "R", record: "Cast-in check" },
  { point: "H", record: "Pre-pour sign-off, photos" }, { point: "R", record: "Docket, slump, cylinder numbers" }, { point: "R", record: "Pour record: block ID and date" },
  { point: "R", record: "Strip record, photos" }, { point: "H", record: "Cylinder result, lift record" }
];
/** A step's wording with the block's own figures in it. */
export const fill = (text: string, b: Block) => text.replace("{ORDER}", order(b).toFixed(2)).replace("{NET}", net(b).toFixed(3)).replace("{W}", String(b.W));

// ---- what the 3D view writes on each step. Points are in the mould's frame in mm: x along the block from one end,
// y up from the bed, z across from one side.
export interface Label { text: string; at: P3 }
export function labels(b: Block, step: number): Label[] {
  const { L, W, H } = b, m = magnets(b), hk = hookHeight(b), a0 = b.anchors[0] ?? 300, a1 = b.anchors[b.anchors.length - 1] ?? L - 300;
  const all: Record<number, [string, P3][]> = {
    0: [["Steel casting bed", [L + 300, 0, W + 300]], ["Release on the footprint only", [L * 0.5, 0, W * 0.5]]],
    1: [[`Chalk line ${L} × ${W}`, [L, 0, W]], ["Centrelines", [L * 0.5, 0, W * 0.5]]],
    2: [[`Side shutter ${m.sideLen} × ${H}`, [L * 0.5, H, W + SHUTTER]], [`Magnet + adapter @ ${m.spacing}`, [m.sideAt[Math.floor(m.perSide / 2)], MAGNET.high, W + 146]]],
    3: [[`End shutter ${W} × ${H}`, [L + SHUTTER, H, W * 0.5]], ["Corners sealed", [L, H, 0]]],
    4: [["50 chairs + wheel spacers", [L * 0.3, H + 650, W]], ["Check against the bar schedule", [L * 0.75, H + 700 + H, 0]]],
    5: [["50 cover on every face", [L, H * 0.5, W]], ["Cage on chairs", [L * 0.4, 50, W * 0.5]]],
    6: [["Anchor bridge — also ties the shutters", [a0, H + 50, -150]], ["2.5 t Swift anchor in recess former", [a1, H, W / 2]], ...(b.pins.length ? [["Locator pin jig", [b.pins[0][0], H + 60, W + 150]] as [string, P3]] : [])],
    7: [["Hold point: sign off before concrete", [L * 0.5, H + 60, W * 0.5]]],
    8: [[`Concrete inside: ${net(b).toFixed(3)} m³ net`, [L * 0.15, H * 0.9, W]], ["Vibrate in layers ≈300", [L * 0.85, H * 0.6, 0]]],
    9: [["Screed to the shutter tops", [L * 0.3, H, W]], ["Poly cover, keep moist", [L * 0.7, H + 20, W * 0.5]]],
    10: [["Magnets released, shutters off", [L + 200, 0, W + 200]], ["Recess for the clutch", [a0, H, W / 2]]],
    11: [[`Lift at 25 MPa only · ≈ ${mass(b).toFixed(2)} t`, [L * 0.5, H + 400 + hk, W / 2]], ["Sling angle 60° max", [L * 0.75, H + 400 + hk * 0.5, W / 2]]]
  };
  return (all[step] ?? []).map(([text, at]) => ({ text, at }));
}

/** A measurement drawn in the 3D view: from a to b, set off by `off`, with its text; `lifted` rides up with the block. */
export interface Dim3 { a: P3; b: P3; off: P3; text: string; lifted?: boolean }
export function dims3(b: Block, step: number): Dim3[] {
  const { L, W, H } = b, m = magnets(b), dg = Math.round(Math.hypot(L, W)), hk = Math.round(hookHeight(b)), hv = H + 650;
  const a0 = b.anchors[0] ?? 300, a1 = b.anchors[b.anchors.length - 1] ?? L - 300, c = b.cover, zs = SHUTTER;
  const d = (a: P3, bb: P3, off: P3, text: string, lifted?: boolean): Dim3 => ({ a, b: bb, off, text, lifted });
  const blk = [d([0, 0, W], [L, 0, W], [0, 0, 260], `${L}`), d([L, 0, W], [L, 0, 0], [260, 0, 0], `${W}`), d([L, 0, W], [L, H, W], [200, 0, 0], `${H}`)];
  const pins = b.pins.flatMap(p => [d([0, H, p[1]], [p[0], H, p[1]], [0, 190, 0], `${p[0]}`), d([p[0], H, 0], [p[0], H, p[1]], [0, 290, 0], `${p[1]}`)]);
  const all: Record<number, Dim3[]> = {
    0: blk.slice(0, 2),
    1: [...blk.slice(0, 2), d([0, 0, 0], [L, 0, W], [0, 0, 0], `diagonal ${dg}`)],
    2: [d([-OVERRUN, H, W + zs], [L + OVERRUN, H, W + zs], [0, 150, 0], `${m.sideLen} side shutter`), d([L + OVERRUN, 0, W + zs], [L + OVERRUN, H, W + zs], [170, 0, 0], `${H}`),
      d([m.sideAt[0], 0, W + 146], [m.sideAt[1], 0, W + 146], [0, 0, 190], `${Math.round(m.sideLen / m.perSide)} c/c`), d([L * 0.88, H, 0], [L * 0.88, H, W], [0, 110, 0], `${W} inside`)],
    3: [d([L + zs, H, 0], [L + zs, H, W], [0, 130, 0], `${W} end shutter`), d([0, H, W + zs], [L, H, W + zs], [0, 150, 0], `${L} inside`), d([L + zs, 0, W], [L + zs, H, W], [200, 0, 0], `${H}`), d([0, 0, 0], [L, 0, W], [0, 0, 0], `diagonal ${dg}`)],
    4: [d([c, hv + c, W - c], [L - c, hv + c, W - c], [0, 0, 220], `${L - 2 * c} cage`), d([L - c, hv + c, W - c], [L - c, hv + c, c], [220, 0, 0], `${W - 2 * c}`), d([L - c, hv + c, W - c], [L - c, hv + H - c, W - c], [200, 0, 0], `${H - 2 * c}`)],
    5: [d([L * 0.5, H, W], [L * 0.5, H, W - c], [0, 90, 0], `${c} cover`), d([L, H, W * 0.5], [L - c, H, W * 0.5], [0, 90, 0], `${c}`), d([L, 0, W], [L, 50, W], [170, 0, 0], "50 chair")],
    6: [d([0, H, W / 2], [a0, H, W / 2], [0, 90, 0], `${a0}`), d([a1, H, W / 2], [L, H, W / 2], [0, 90, 0], `${L - a1}`), d([a1, H + 50, W / 2], [a1, H + 50, W], [0, 70, 0], `${W / 2}`),
      d([a1, H + 50, -160], [a1, H + 50, W + 160], [0, 190, 0], `${bridgeLength(b)} bridge`), ...pins],
    7: blk,
    8: [d([L, 0, W], [L, H, W], [200, 0, 0], `${H} deep`), d([0, 0, W], [0, Math.min(300, H), W], [-170, 0, 0], `layer ${Math.min(300, H)}`), d([0, H, W], [L, H, W], [0, 140, 0], `${L}`)],
    9: [d([0, H + 40, 0], [L, H + 40, 0], [0, 0, -260], `${L}`), d([0, H + 40, 0], [0, H + 40, W], [-260, 0, 0], `${W}`), d([0, 0, 0], [0, H, 0], [-200, 0, -60], `${H}`)],
    10: [...blk, d([0, H, W / 2], [a0, H, W / 2], [0, 80, 0], `${a0}`), d([a1, H, W / 2], [L, H, W / 2], [0, 80, 0], `${L - a1}`)],
    11: [d([a0, H, W / 2], [a1, H, W / 2], [0, 0, 320], `${a1 - a0} between anchors`, true), d([L / 2, H, W / 2], [L / 2, H + hk, W / 2], [0, 0, 0], `${hk} min hook height`, true), d([L, 0, W], [L, H, W], [200, 0, 0], `${H}`, true)]
  };
  return all[step] ?? [];
}
