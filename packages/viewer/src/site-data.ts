// A site (#47): elements placed on one ground plan. Pure geometry, unit-tested in Node: an element's footprint from
// its scene data, where a placed point lands on site, snapping, and a free spot for a new element.
import type { SceneData } from "./scene-data.ts";

/** Where an element sits on site: its own origin at (x, y) mm, turned rot degrees anticlockwise seen from above. */
export interface Place { x: number; y: number; rot: number }
/** A plan box in mm. */
export interface Box2 { x0: number; y0: number; x1: number; y1: number }

/** The element's footprint in its own plan frame (mm), from the scene bounds (scene x = model x, scene z = −model y). */
export const footprint = (d: SceneData): Box2 => ({ x0: d.bounds.min[0] * 1000, x1: d.bounds.max[0] * 1000, y0: -d.bounds.max[2] * 1000, y1: -d.bounds.min[2] * 1000 });

/** A point of the element's own plan, on site. */
export function onSite(p: [number, number], at: Place): [number, number] {
  const r = (at.rot * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [at.x + p[0] * c - p[1] * s, at.y + p[0] * s + p[1] * c];
}

/** The footprint placed on site, as a plan box round its turned corners. */
export function siteBox(f: Box2, at: Place): Box2 {
  const pts = ([[f.x0, f.y0], [f.x1, f.y0], [f.x1, f.y1], [f.x0, f.y1]] as [number, number][]).map(p => onSite(p, at));
  return { x0: Math.min(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), x1: Math.max(...pts.map(p => p[0])), y1: Math.max(...pts.map(p => p[1])) };
}

export const snap = (v: number, step = 100) => Math.round(v / step) * step + 0;   // + 0: no −0

/** A place for a new element clear of the others: in a row along x, `gap` mm past the last one, its front on y = 0. */
export function freeSpot(f: Box2, others: Box2[], gap = 2000): Place {
  if (!others.length) return { x: snap(-f.x0), y: snap(-f.y0), rot: 0 };
  const right = Math.max(...others.map(b => b.x1)), front = Math.min(...others.map(b => b.y0));
  return { x: snap(right + gap - f.x0), y: snap(front - f.y0), rot: 0 };
}

/** The place that puts the footprint's middle on a point (a drop on the ground). */
export function centredAt(f: Box2, p: [number, number], rot = 0): Place {
  const c = onSite([(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2], { x: 0, y: 0, rot });
  return { x: snap(p[0] - c[0]), y: snap(p[1] - c[1]), rot };
}
