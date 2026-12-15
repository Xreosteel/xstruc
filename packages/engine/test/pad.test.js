// The pad (#46b): a slab on ground with thickened edges, kerbs and a drain; the example is a real job's wash pad,
// within a few per cent of XReo's bar schedule for it (2,297 kg: mats 1,976, edge bars 241, thickening 80).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModel, PAD_CFG, canonicalOutput } from "../src/index.ts";

test("the wash pad: mats, edge bars, thickening bars, close to XReo's schedule", () => {
  const M = buildModel(PAD_CFG);
  assert.deepEqual(M.errors, []);
  assert.equal(M.kind, "pad");
  const kg = l => M.bars.filter(b => b.layer === l).reduce((s, b) => s + b.kg, 0);
  const mats = kg("A") + kg("B") + kg("C") + kg("D");
  assert.ok(Math.abs(mats - 1976) / 1976 < 0.05, "mats " + mats.toFixed(0));
  assert.ok(Math.abs(kg("E") - 240.6) / 240.6 < 0.05, "edge bars " + kg("E").toFixed(0));
  assert.ok(Math.abs(kg("K") - 79.9) / 79.9 < 0.05, "thickening " + kg("K").toFixed(0));
  assert.ok(Math.abs(M.kg - 2296.7) / 2296.7 < 0.04, "total " + M.kg.toFixed(0));
  // one edge-bar shape per edge, as XReo scheduled them: legs top / down the splay / bottom / up
  const edge = M.marks.filter(m => m.layer === "E").map(m => [m.qty, m.dims.map(d => d[1])]);
  assert.deepEqual(edge.map(e => e[0]).sort((a, b) => a - b), [52, 92]);
  const [ends, sides] = [edge.find(e => e[0] === 52)[1], edge.find(e => e[0] === 92)[1]];
  for (const [got, want] of [[ends, [300, 800, 250, 500]], [sides, [300, 700, 250, 650]]]) got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 80, got + " vs XReo " + want));
  // the bottom bars turn up at the end faces; stock lengths; marks
  assert.ok(M.marks.some(m => m.layer === "A" && m.code === "L" && m.dims.some(d => d[0] === "C" && Math.abs(d[1] - 300) < 5)));
  assert.ok(M.bars.every(b => b.len <= 6000));
  assert.ok(M.marks.every(m => /^WP\d\d$/.test(m.mark)));
});

test("bars inside the concrete: top bars below the falling top, edge bars in the thickening", () => {
  const M = buildModel(PAD_CFG), { length: L, width: W, thickness: T, fallTo, edge } = M.pad;
  for (const b of M.bars) for (const p of b.pts) {
    assert.ok(p[0] >= 50 && p[0] <= L - 50 && p[1] >= 50 && p[1] <= W - 50, b.mark + " in plan " + p);
    assert.ok(p[2] >= -edge.depth + 50 && p[2] <= T + 150 - 50, b.mark + " height " + p);
  }
  // the top mats come down with the fall: lower at the drain than at the ends
  const top = M.bars.filter(b => b.layer === "D"), atEnd = Math.max(...top.map(b => b.pts[0][2])), atDrain = Math.min(...top.map(b => Math.min(...b.pts.map(p => p[2]))));
  assert.ok(atEnd - atDrain > 0.8 * (T - fallTo), "fall " + atEnd + " → " + atDrain);
  // no top bar runs through the drain channel
  const { at, rebate } = M.pad.drain;
  assert.ok(!M.bars.filter(b => b.layer === "C" || b.layer === "D").some(b => b.pts.some(p => Math.abs(p[0] - at) < rebate / 2)), "top bars clear of the channel");
  // concrete: the slab section along the pad, side thickenings, side kerbs, bumpers
  assert.deepEqual(M.solids.map(s => s.kind + ":" + s.axis), ["slab:y", "edge thickening:x", "edge thickening:x", "side kerb:y", "side kerb:y", "bumper:y", "bumper:y"]);
});

test("variants: no drain, no kerbs, other bars; bad inputs refused", () => {
  const flat = buildModel({ ...PAD_CFG, drain: null, fallTo: null });
  assert.deepEqual(flat.errors, []);
  assert.ok(flat.bars.filter(b => b.layer === "D").every(b => b.pts.every(p => Math.abs(p[2] - (408 - 56)) < 1)), "a flat top");
  const bare = buildModel({ ...PAD_CFG, kerbs: { ends: null, sides: null }, bars: { mats: "N16-200 TOP & BOT", edge: "N12-300", thickening: "2-N12" }, laps: { "12": 500, "16": 650 } });
  assert.deepEqual(bare.errors, []);
  assert.ok(bare.kg > buildModel(PAD_CFG).kg);
  for (const bad of [{ length: 0 }, { bars: { ...PAD_CFG.bars, mats: "N12" } }, { laps: {} }, { drain: { ...PAD_CFG.drain, at: 200 } }, { edge: { depth: 192, flat: 3000, splay: 1000 } }]) {
    const M = buildModel({ ...PAD_CFG, ...bad });
    assert.ok(M.errors.length > 0, JSON.stringify(bad));
    assert.equal(M.bars.length, 0);
  }
});

test("pads build the same every time", () => {
  assert.equal(canonicalOutput(buildModel(PAD_CFG)), canonicalOutput(buildModel(structuredClone(PAD_CFG))));
});
