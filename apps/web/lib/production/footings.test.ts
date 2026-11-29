// The production plan's figures for the sample footing blocks: the cage is the engine's, the mould and bed sums are
// the plan's own. The expected numbers are the plan's as first issued (F1–F3, 300 blocks, a 12 × 3.5 m bed).
import { describe, expect, it } from "vitest";
import { BED_DEFAULT, BLOCK_IDS, STEPS, block, chairsAt, cutList, dims3, fill, gross, kit, labels, magnetCheck, magnets, mass, net, order, planBeds, sideRibs } from "./footings";
import { bedSvg, endShutterSvg, planSvg, sectionSvg, sideShutterSvg } from "./drawings";

const [F1, F2, F3] = BLOCK_IDS.map(block);

describe("the blocks", () => {
  it("take their size and cage from the engine's sample cages", () => {
    expect([F1.L, F1.W, F1.H, F1.cover]).toEqual([2650, 900, 350, 50]);
    expect([F1.pieces, F2.pieces, F3.pieces]).toEqual([64, 22, 20]);
    expect([F1.kg, F2.kg, F3.kg].map(k => k.toFixed(2))).toEqual(["81.40", "55.33", "47.35"]);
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
    expect(net(F1).toFixed(3)).toBe("0.824");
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
  it("plans the 300 blocks on one 12 × 3.5 m bed", () => {
    const p = planBeds(BED_DEFAULT);
    expect(p.lanes).toBe(2);
    expect(p.rows.map(r => [r.id, r.perPour, r.pours])).toEqual([["F1", 8, 29], ["F2", 14, 5], ["F3", 18, 1]]);
    expect([p.qty, p.pours, p.days]).toEqual([300, 35, 105]);
    expect(p.weeks).toBeCloseTo(17.5);
    expect(p.orderAll).toBeGreaterThan(p.netAll);
  });
  it("goes faster with more beds and a shorter cycle, and says when the bed is too narrow", () => {
    const p = planBeds({ length: 12, width: 3.5, beds: 2, cycle: 1 });
    expect(p.rows[0].perPour).toBe(16); expect(p.days).toBe(p.pours);
    expect(planBeds({ ...BED_DEFAULT, width: 1.2 })).toMatchObject({ lanes: 0, pours: 0 });
  });
});

describe("the steps", () => {
  it("are twelve, with one hold point before the pour", () => {
    expect(STEPS).toHaveLength(12);
    expect(STEPS.map((s, i) => (s.hold ? i : -1)).filter(i => i >= 0)).toEqual([7]);
    expect(STEPS[8].show.conc).toBe("pour");
    expect(fill(STEPS[8].todo[0], F1)).toContain("Order 0.87 m³ per block (0.824 m³ net");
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
  it("are complete SVG markup with their key dimensions", () => {
    for (const b of [F1, F2, F3]) for (const svg of [planSvg(b, 600, 430), sectionSvg(b, 600, 430), sideShutterSvg(b, 600, 300), endShutterSvg(b, 600, 300), bedSvg(b, planBeds(BED_DEFAULT), 12000, 3500, 600, 260)]) {
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg.length).toBeGreaterThan(300);
    }
    expect(planSvg(F1, 600, 430)).toContain(">2650 inside<");
    expect(planSvg(F1, 600, 430)).toContain("3102 overall on the bed");
    expect(planSvg(F1, 600, 430)).toContain("pin 98 from end, 200 from side");
    expect(sectionSvg(F2, 600, 430)).toContain(">500 lig<");
    expect(sectionSvg(F2, 600, 430)).toContain("1332 overall");
    expect(sideShutterSvg(F1, 600, 300)).toContain("2810 side shutter");
  });
});
