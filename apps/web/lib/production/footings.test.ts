// The production plan's figures for the sample footing blocks: the cage is the engine's, the mould and bed sums are
// the plan's own. The expected numbers are the plan's as first issued (F1–F3, 300 blocks, a 12 × 3.5 m bed).
import { describe, expect, it } from "vitest";
import { BED_DEFAULT, BLOCK_IDS, ITP, STEPS, block, chairsAt, cutList, dims3, fill, footprint, gross, kit, labels, magnetCheck, magnets, mass, net, order, planBeds, sideRibs } from "./footings";
import { bedSvg, endShutterSvg, naturalHeight, planSvg, sectionSvg, sideShutterSvg } from "./drawings";

const [F1, F2, F3] = BLOCK_IDS.map(block);

describe("the blocks", () => {
  it("take their size and cage from the engine's sample cages", () => {
    expect([F1.L, F1.W, F1.H, F1.cover]).toEqual([2650, 900, 350, 50]);
    expect([F1.pieces, F2.pieces, F3.pieces]).toEqual([64, 22, 20]);
    expect([F1.kg, F2.kg, F3.kg].map(k => k.toFixed(2))).toEqual(["80.16", "52.80", "44.82"]);
    expect(F1.ligX).toHaveLength(18);
    expect([F1.ligX[0], F1.ligX[17]]).toEqual([82, 2568]);
    expect(F2.ligX).toEqual([90, 354, 618, 882, 1146, 1410]);
    expect(F1.anchors).toEqual([300, 2350]);
    expect(F1.pins).toEqual([[98, 200]]);
    expect(F3.pins).toEqual([]);
    expect(F1.bars.every(b => b.path.length >= 2 && b.r > 0)).toBe(true);
    expect(F1.qty + F2.qty + F3.qty).toBe(300);
  });
  it("hold the concrete the plan gives", () => {
    expect(gross(F1).toFixed(3)).toBe("0.835");
    expect(net(F1).toFixed(3)).toBe("0.825");
    expect(order(F1).toFixed(2)).toBe("0.87");
    expect(mass(F1).toFixed(2)).toBe("2.05");
    expect([gross(F2), gross(F3)].map(v => v.toFixed(3))).toEqual(["0.810", "0.648"]);
    expect(mass(F1)).toBeLessThanOrEqual(2.1);   // the drawings' lifting mass limit
  });
});

describe("the mould", () => {
  it("sets the magnets out", () => {
    expect(magnets(F1)).toMatchObject({ sideLen: 2810, spacing: 600, perSide: 5, perEnd: 2, total: 14, endAt: [225, 675] });
    expect(magnets(F2)).toMatchObject({ sideLen: 1660, spacing: 500, perSide: 4, perEnd: 3, total: 14, endAt: [150, 450, 750] });
    expect(magnets(F3)).toMatchObject({ sideLen: 1360, perSide: 3, perEnd: 3, total: 12 });
    expect(magnets(F1).sideAt[0]).toBe(-80 + 2810 / 10);
  });
  it("checks the magnets against the wet concrete", () => {
    const c = magnetCheck(F1);
    expect(c.pressure).toBeCloseTo(8.75); expect(c.push).toBeCloseTo(1.531, 3); expect(c.tied).toBe(false);
    expect(c.perM).toBeCloseTo(4.5); expect(c.factor).toBeGreaterThan(2.9);
    const d = magnetCheck(F2);
    expect(d.pressure).toBe(15); expect(d.push).toBeCloseTo(4.5); expect(d.tied).toBe(true); expect(d.base).toBeCloseTo(3);
    expect(d.factor).toBeCloseTo(1.8); expect(d.endLoad).toBeCloseTo(2.7); expect(d.endHold).toBeCloseTo(8.1);
    expect(c.rows).toHaveLength(6);
  });
  it("lists the kit and the steel to cut", () => {
    expect(chairsAt(F1)).toHaveLength(4);
    expect(kit(F1).map(r => r.item)).toContain("Locator pin jig");
    expect(kit(F3).map(r => r.item)).not.toContain("Locator pin jig");
    expect(kit(F1).find(r => r.item === "50 mm chairs")?.qty).toBe("12");
    expect(sideRibs(F1)).toEqual([40, 440, 840, 1240, 1640, 2040, 2440]);
    const cut = cutList(F1);
    expect(cut.rows.find(r => r.part === "Side shutter face plate")?.kgEach).toBeCloseTo(2810 * 350 * 6 * 7.85e-6);
    expect(cut.total).toBeCloseTo(cut.rows.reduce((s, r) => s + r.qty * r.kgEach, 0));
    expect(cut.total).toBeGreaterThan(150); expect(cut.total).toBeLessThan(260);
    expect(cut.sideKg).toBeGreaterThan(cut.endKg);
  });
});

describe("the bed planner", () => {
  it("lays the moulds, magnets and all, on XReo's 36 × 2.4 m bed", () => {
    expect([footprint(F1), footprint(F2), footprint(F3)]).toEqual([{ along: 3102, across: 1332 }, { along: 1952, across: 1332 }, { along: 1652, across: 1332 }]);
    const p = planBeds(BED_DEFAULT);
    // F1 lengthways, one row (two rows need 2 × 1332 + 100 > 2,400 − 200); F2 and F3 hold more turned across the bed
    expect(p.rows.map(r => [r.id, r.turn, r.lanes, r.perLane, r.perPour])).toEqual([["F1", "along", 1, 11, 11], ["F2", "across", 1, 24, 24], ["F3", "across", 1, 24, 24]]);
    // part pours share the bed: the last F1 pour takes 6 F2, the last F2 pour takes the 8 F3
    expect(p.pours.map(q => [q.n, q.to, q.items.map(it => `${it.count}${it.id}`).join("+")])).toEqual([[1, 20, "11F1"], [21, 21, "8F1+6F2"], [22, 23, "24F2"], [24, 24, "10F2+8F3"]]);
    expect([p.qty, p.pourCount, p.days]).toEqual([300, 24, 72]);
    expect(p.pours.flatMap(q => Array(q.to - q.n + 1).fill(q.items)).flat().reduce((s, it) => s + it.count, 0)).toBe(300);
    expect(p.moulds).toEqual([{ id: "F1", count: 11, magnets: 154 }, { id: "F2", count: 24, magnets: 336 }, { id: "F3", count: 8, magnets: 96 }]);
    expect(p.pours[0].m3).toBeCloseTo(11 * order(F1), 6);
    expect(p.orderAll).toBeGreaterThan(p.netAll);
  });
  it("follows the gap, the moulds there are, more beds, the cycle, and says when the bed is too narrow", () => {
    expect(planBeds({ ...BED_DEFAULT, gap: 0 }).rows.map(r => r.perPour)).toEqual([11, 26, 26]);
    const few = planBeds({ ...BED_DEFAULT, moulds: { F1: 6 } });
    expect(few.rows[0]).toMatchObject({ capacity: 11, perPour: 6 });
    expect(few.pours[0].items).toEqual([{ id: "F1", count: 6 }]);
    const two = planBeds({ ...BED_DEFAULT, beds: 2, cycle: 1 });
    expect(two.rows[0].perPour).toBe(22); expect(two.days).toBe(two.pourCount);
    const wide = planBeds({ ...BED_DEFAULT, width: 3.5 });
    // on a 3.5 m bed two rows of F1 fit lengthways (22), but turned across one row holds 24
    expect(wide.rows[0]).toMatchObject({ turn: "across", lanes: 1, perPour: 24 });
    expect(planBeds({ ...BED_DEFAULT, width: 1.2 })).toMatchObject({ pourCount: 0, pours: [] });
  });
});

describe("the steps", () => {
  it("are twelve, with one hold point before the pour", () => {
    expect(STEPS).toHaveLength(12);
    expect(STEPS.map((s, i) => (s.hold ? i : -1)).filter(i => i >= 0)).toEqual([7]);
    expect(ITP).toHaveLength(12);
    expect(ITP.map((t, i) => (t.point === "H" ? i : -1)).filter(i => i >= 0)).toEqual([7, 11]);
    expect(STEPS[8].show.conc).toBe("pour");
    expect(fill(STEPS[8].todo[0], F1)).toContain("Order 0.87 m³ per block (0.825 m³ net");
    expect(fill(STEPS[1].todo[0], F1)).toContain("length × 900");
  });
  it("have labels and measurements for every block", () => {
    for (const b of [F1, F2, F3]) for (let i = 0; i < STEPS.length; i++) {
      expect(labels(b, i).length).toBeGreaterThan(0);
      expect(dims3(b, i).length).toBeGreaterThan(1);
      for (const d of dims3(b, i)) expect([...d.a, ...d.b, ...d.off].every(Number.isFinite)).toBe(true);
    }
    expect(dims3(F1, 11)[0].text).toBe("2050 between anchors");
    expect(dims3(F1, 6).map(d => d.text)).toEqual(expect.arrayContaining(["300", "450", "1220 bridge", "98", "200"]));
  });
});

describe("the drawings", () => {
  it("are complete SVG sheets with their key dimensions", () => {
    for (const b of [F1, F2, F3]) for (const svg of [planSvg(b, 600, 430), sectionSvg(b, 600, 430), sideShutterSvg(b, 600, 300), endShutterSvg(b, 600, 300), bedSvg(b, planBeds(BED_DEFAULT).rows[BLOCK_IDS.indexOf(b.id)], 36000, 2400, 100, 1000, 250)]) {
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg).toMatch(/<pattern id="\w+-conc"/);
    }
    expect(planSvg(F1, 600, 430)).toContain(">2650 INSIDE<");
    expect(planSvg(F1, 600, 430)).toContain("3102 OVERALL ON THE BED");
    expect(planSvg(F1, 600, 430)).toContain("PIN 98 / 200");
    expect(planSvg(F1, 900, 430)).toContain(">F1 · 2650 × 900 × 350<");
    expect(sectionSvg(F2, 600, 430)).toContain(">500<");
    expect(naturalHeight("plan", F1, 1000)).toBeLessThan(naturalHeight("plan", F2, 1000));
    expect(naturalHeight("bed", F1, 1000, [36000, 2400])).toBeLessThan(250);
    expect(sectionSvg(F2, 600, 430)).toContain("1332 OVERALL");
    expect(sideShutterSvg(F1, 600, 300)).toContain("2810 SIDE SHUTTER");
    expect(bedSvg(F1, planBeds(BED_DEFAULT).rows[0], 36000, 2400, 100, 1000, 250)).toContain("11 MOULDS @ 3202 (3102 + 100 GAP)");
  });
  it("cut the engine's cage in the section: a lig drawn along its path and the bars as dots", () => {
    const svg = sectionSvg(F1, 700, 470);
    expect((svg.match(/<polyline points=/g) ?? []).length).toBeGreaterThanOrEqual(1);
    expect((svg.match(/<circle [^>]*r="[\d.]+" fill="#1b2026"\/>/g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
});
