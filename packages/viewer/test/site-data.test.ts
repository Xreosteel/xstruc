// The site's plan geometry (#47): footprints, turning, snapping, a free spot and a drop centred on a point.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModel, CAGE_EXAMPLES, PAD_CFG } from "@xstruc/engine";
import { centredAt, footprint, freeSpot, onSite, sceneData, siteBox, snap } from "../src/index.ts";

test("footprint: an element's plan box in its own frame (mm)", () => {
  const f = footprint(sceneData(buildModel(PAD_CFG)));
  assert.deepEqual([f.x0, f.y0, f.x1, f.y1].map(Math.round), [0, 0, 13500, 7500]);
  const c = footprint(sceneData(buildModel(CAGE_EXAMPLES.F1)));
  assert.deepEqual([c.x0, c.x1].map(Math.round), [0, 2650]);
});

test("placing: turned anticlockwise about the element's origin, boxes round the turned corners, snapped", () => {
  assert.deepEqual(onSite([1000, 0], { x: 500, y: 200, rot: 90 }).map(v => Math.round(v)), [500, 1200]);
  const b = siteBox({ x0: 0, y0: 0, x1: 4000, y1: 2000 }, { x: 10000, y: 0, rot: 90 });
  assert.deepEqual([b.x0, b.y0, b.x1, b.y1].map(Math.round), [8000, 0, 10000, 4000]);
  assert.equal(snap(1234), 1200); assert.equal(snap(1250), 1300); assert.equal(Object.is(snap(-49), -0), false);
});

test("a free spot in a row past the others; a drop centred on the pointer", () => {
  const f = { x0: 0, y0: 0, x1: 2650, y1: 900 };
  assert.deepEqual(freeSpot(f, []), { x: 0, y: 0, rot: 0 });
  assert.deepEqual(freeSpot(f, [{ x0: 0, y0: 0, x1: 13500, y1: 7500 }]), { x: 15500, y: 0, rot: 0 });
  assert.deepEqual(centredAt(f, [5000, 3000]), { x: 3700, y: 2600, rot: 0 });
  // turned a quarter: the middle still lands on the point
  const p = centredAt(f, [5000, 3000], 90), mid = onSite([1325, 450], p);
  assert.ok(Math.abs(mid[0] - 5000) <= 50 && Math.abs(mid[1] - 3000) <= 50, JSON.stringify(mid));
});
