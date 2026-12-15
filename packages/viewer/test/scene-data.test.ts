// The viewer's scene data from the engine's examples: every bar becomes segments in its layer, the fixing steps show
// the right layers, the concrete and bounds frame the element. Pure (no WebGL), so it runs in Node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModel, DEFAULT_CFG, PANEL_CFG, PIT_CFG, CAGE_EXAMPLES, PAD_CFG } from "@xstruc/engine";
import { sceneData, stepLayers, toScene } from "../src/scene-data.ts";

test("floor: every bar is drawn, in its layer, in fixing order", () => {
  const M = buildModel(DEFAULT_CFG), D = sceneData(M);
  const drawn = M.bars.filter(b => b.pts && b.pts.length > 1);
  assert.equal(D.bars.length, drawn.length + ((M as any).wires || []).length);
  const segs = Object.values(D.layers).reduce((n, L) => n + L.segments.length, 0) + D.context.length;
  assert.equal(segs, drawn.reduce((n, b) => n + b.pts.length - 1, 0));
  assert.deepEqual(D.order, (M as any).ORDER.filter((id: string) => D.layers[id] && (D.layers[id].segments.length || id === "CH")));
  assert.ok(D.order.includes("BM") && D.order.includes("CH"));
  for (const id of ["A", "B", "C", "D"]) assert.ok(D.layers[id].segments.length > 100, "layer " + id + " has its bars");
  assert.ok(D.context.length > 0, "the starters below are context");
  assert.ok(D.concrete.some(p => p.kind === "slab") && D.concrete.some(p => p.kind === "beam") && D.concrete.some(p => p.kind === "column"));
  const [w, , d] = [0, 1, 2].map(k => D.bounds.max[k] - D.bounds.min[k]);
  assert.ok(w > 14 && w < 20 && d > 9 && d < 16, "bounds are the floor's size in metres");
});

test("a floor without beams or columns has no steps for them", () => {
  const M = buildModel({ ...DEFAULT_CFG, features: { ...(DEFAULT_CFG as any).features, beams: false, columns: false, stair: false } } as never);
  const D = sceneData(M as never);
  assert.ok(!D.order.includes("BM") && !D.order.includes("ST"), D.order.join(","));
  assert.ok(D.order.includes("A") && D.order.includes("D"));
});

test("panel: faces in their order, the window cut out of the concrete", () => {
  const P = buildModel(PANEL_CFG), D = sceneData(P);
  assert.equal(D.kind, "panel");
  assert.deepEqual(D.order.slice(0, 2), ["FF1", "FF2"]);
  assert.ok(D.layers.FF1.segments.length > 0, "the far-face mesh wires are drawn");
  assert.equal(D.concrete.length, 1);
  assert.equal(D.concrete[0].holes.length, 1);
  assert.equal(D.concrete[0].z1, 200);
});

test("fixing steps: the step's layer solid, the ones below faint, the rest hidden", () => {
  const order = ["BM", "A", "B", "CH", "C", "D"];
  assert.deepEqual(stepLayers(order, 2), { solid: ["B"], ghost: ["BM", "A"], hidden: ["CH", "C", "D"] });
  assert.deepEqual(stepLayers(order, null), { solid: order, ghost: [], hidden: [] });
});

test("model mm to scene metres, y up", () => {
  assert.deepEqual(toScene([1000, 2000, 300]), [1, 0.3, -2]);
});

test("grids and run tags: four by three grid lines on the floor, one tag per labelled run", () => {
  const M = buildModel(DEFAULT_CFG), D = sceneData(M);
  assert.deepEqual(D.grids.map(g => g.name), ["1", "2", "3", "4", "A", "B", "C"]);
  const labelled = (M as any).runs.filter((r: any) => r.label && (r.dist || r.tagPos));
  assert.equal(D.tags.length, labelled.length);
  const a = D.tags.find(t => t.layer === "A" && t.line)!;
  assert.ok(a && /N16-200/.test(a.label), "layer A's main mat is tagged on its distribution line");
  const [p, q] = a.line!;
  assert.ok(a.at[2] <= Math.max(p[2], q[2]) && a.at[2] >= Math.min(p[2], q[2]), "the tag sits on its line");
  const P = sceneData(buildModel(PANEL_CFG));
  assert.equal(P.grids.length, 0, "a panel has no grids");
  assert.ok(P.tags.some(t => t.layer === "NF1"));
});

test("pit: base and ramp, thickenings and walls as concrete (sideways prisms for the ramp and the side walls)", () => {
  const M = buildModel(PIT_CFG as never);
  const D = sceneData(M as never);
  assert.equal(D.kind, "pit");
  assert.deepEqual(D.concrete.map(p => p.kind + ":" + (p.axis ?? "z")), ["base and ramp:x", "thickening:z", "thickening:z", "thickening:z", "wall:x", "wall:x", "wall:z", "internal wall:z"]);
  assert.deepEqual(D.order, ["K", "A", "B", "W", "C", "D", "H", "I", "U"]);
  // the ramp lifts the base: the scene spans the wall height plus the thickening below
  assert.ok(Math.abs(D.bounds.max[1] - 2.85) < 0.01 && Math.abs(D.bounds.min[1] + 0.15) < 0.01, JSON.stringify(D.bounds));
  // every bar inside the concrete's bounds
  for (const b of D.bars) for (const p of b.pts) assert.ok(p[0] >= 0 && p[0] <= 5000 && p[1] >= 0 && p[1] <= 9425 && p[2] >= -150 && p[2] <= 2850);
});

test("cage: bars drawn with their bends and hooks, the block, cast-ins, four steps", () => {
  const M = buildModel(CAGE_EXAMPLES.F1), D = sceneData(M);
  assert.equal(D.kind, "cage");
  assert.deepEqual(D.order, ["B1", "B2", "L1", "T1"]);
  assert.equal(D.bars.length, 64);
  // the drawn path (arcs, 135° hooks) has more segments than the scheduling polyline
  const lig = M.bars.find(b => b.layer === "L1")!;
  assert.ok((lig.path as number[][]).length > lig.pts.length + 20);
  assert.equal(D.layers.L1.segments.length, 18 * ((lig.path as number[][]).length - 1));
  assert.equal(D.concrete.length, 1);
  assert.equal(D.castins.length, 7);   // 2 anchors (shaft, foot, head) and a locator pin
  const pin = D.castins[6];
  assert.ok(pin.b[1] > 0.35, "the pin stands above the top");
  // bounds: the block (2.65 × 0.9 × 0.35 m) and the pin above it
  assert.deepEqual(D.bounds.min.map(v => +v.toFixed(3)), [0, 0, -0.9]);
  assert.ok(D.bounds.max[0] === 2.65 && Math.abs(D.bounds.max[1] - 0.425) < 1e-9);
});

test("pad: the slab as a section pushed across, thickenings below the soffit, six steps", () => {
  const D = sceneData(buildModel(PAD_CFG));
  assert.equal(D.kind, "pad");
  assert.deepEqual(D.order, ["E", "K", "A", "B", "C", "D"]);
  assert.equal(D.concrete.length, 7);
  assert.equal(D.concrete[0].axis, "y");
  // scene frame: x along, y up, z = −(model y); the drain trench 0.2 below the soffit, the kerbs 0.558 above it
  assert.ok(Math.abs(D.bounds.min[1] + 0.2) < 1e-6 && Math.abs(D.bounds.max[1] - 0.558) < 1e-6, JSON.stringify(D.bounds));
  assert.ok(Math.abs(D.bounds.max[0] - 13.5) < 1e-6 && Math.abs(D.bounds.min[2] + 7.5) < 1e-6);
});
