"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BED_DEFAULT, BLOCK_IDS, STEPS, block as blockOf, cutList, fill, gross, kit, magnetCheck, mass, net, order, planBeds, STEEL_KG_M3, CONCRETE_T_M3, LIFT_MPA,
  type BedInput, type Block, type BlockId
} from "@/lib/production/footings";
import { bedSvg, endShutterSvg, planSvg, sectionSvg, sideShutterSvg, INK, SECTION_KEY } from "@/lib/production/drawings";
import { MouldViewer, type MouldViewerHandle } from "./MouldViewer";

const kg2 = (v: number) => v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A drawing that fills its card: built again for the card's size, so its text stays one size at any width. */
function Drawing({ build, minHeight, testid }: { build: (w: number, h: number) => string; minHeight: number; testid?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = box.current!, measure = () => setSize([el.clientWidth, el.clientHeight]);
    const ro = new ResizeObserver(measure); ro.observe(el); measure();
    return () => ro.disconnect();
  }, []);
  const svg = useMemo(() => (size && size[0] > 0 ? build(size[0], size[1]) : ""), [build, size]);
  return <div ref={box} className="card relative overflow-hidden" style={{ minHeight }} data-testid={testid}><svg className="absolute inset-0 h-full w-full" dangerouslySetInnerHTML={{ __html: svg }} /></div>;
}

const Swatch = ({ color, dashed, children }: { color: string; dashed?: boolean; children: React.ReactNode }) => (
  <span><i className="mr-1.5 inline-block h-2.5 w-3.5 rounded-sm align-middle" style={dashed ? { border: "2px dashed " + color } : { background: color }} />{children}</span>
);

/**
 * The precast production plan for the sample footing blocks F1–F3: one block cast step by step in 3D, the mould kit
 * and an indicative magnet check, measured mould drawings and the shutter cut list, the bed planner, the concrete,
 * the QA record and what is offered. The cage and its figures are the engine's (lib/production/footings.ts).
 */
export function ProductionPlan() {
  const [id, setId] = useState<BlockId>("F1");
  const [step, setStep] = useState(0);
  const [measurements, setMeasurements] = useState(true);
  const [bed, setBed] = useState<BedInput>(BED_DEFAULT);
  const viewer = useRef<MouldViewerHandle>(null);
  const stepList = useRef<HTMLOListElement>(null);

  // the block follows the address (#f2), so a block's plan can be linked to
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1).toUpperCase(); setId((BLOCK_IDS as string[]).includes(h) ? (h as BlockId) : "F1"); };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const go = useCallback((i: number) => setStep(Math.max(0, Math.min(STEPS.length - 1, i))), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, select, textarea")) return;
      if (e.key === "ArrowRight") setStep(s => Math.min(STEPS.length - 1, s + 1));
      if (e.key === "ArrowLeft") setStep(s => Math.max(0, s - 1));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => {   // keep the current step in view in its list (a column beside the 3D view, a row under it on a phone)
    const ol = stepList.current, li = ol?.children[step] as HTMLElement | undefined; if (!ol || !li) return;
    if (ol.scrollHeight > ol.clientHeight + 2) ol.scrollTop = li.offsetTop - ol.clientHeight / 2 + li.offsetHeight / 2;
    if (ol.scrollWidth > ol.clientWidth + 2) ol.scrollLeft = li.offsetLeft - ol.clientWidth / 2 + li.offsetWidth / 2;
  }, [step]);

  const b: Block = useMemo(() => blockOf(id), [id]);
  const blocks = useMemo(() => BLOCK_IDS.map(blockOf), []);
  const plan = useMemo(() => planBeds(bed, blocks), [bed, blocks]);
  const cut = useMemo(() => cutList(b), [b]);
  const s = STEPS[step];
  const drawPlan = useCallback((w: number, h: number) => planSvg(b, w, h), [b]);
  const drawSection = useCallback((w: number, h: number) => sectionSvg(b, w, h), [b]);
  const drawSide = useCallback((w: number, h: number) => sideShutterSvg(b, w, h), [b]);
  const drawEnd = useCallback((w: number, h: number) => endShutterSvg(b, w, h), [b]);
  const drawBed = useCallback((w: number, h: number) => bedSvg(b, plan, bed.length * 1000, bed.width * 1000, w, h), [b, plan, bed]);
  const num = (key: keyof BedInput, fallback: number) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBed(v => ({ ...v, [key]: Number(e.target.value) || fallback }));

  return (
    <div className="plan-page grid gap-10" data-testid="production">
      <header className="grid gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <div className="text-sm text-muted">XReo Reinforcement · Precast production plan</div>
            <h1 className="text-3xl font-semibold" data-testid="production-title">Casting the {b.id} footing — {b.use}</h1>
          </div>
          <nav className="ml-auto flex flex-wrap gap-2" aria-label="Footing type" data-testid="block-pick">
            {BLOCK_IDS.map(k => <button key={k} type="button" className={"btn " + (k === id ? "btn-primary" : "")} aria-current={k === id ? "page" : undefined} onClick={() => { location.hash = k.toLowerCase(); }}>{k}</button>)}
          </nav>
        </div>
        <p className="max-w-[72ch] text-muted">From clean steel bed to lifted block, one step at a time. Steel side and end shutters held by shuttering magnets, the XReo cage on 50 chairs, lifting anchors set from a bridge across the shutters, N32 concrete, lift at {LIFT_MPA} MPa.</p>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-x-7 gap-y-3 border-t border-line pt-4" data-testid="production-meta">
          {[["Block", `${b.L} × ${b.W} × ${b.H}`], ["Quantity", `${b.qty} blocks`], ["Concrete", `${gross(b).toFixed(3)} m³ · ${mass(b).toFixed(2)} t`], ["Cage", `${b.pieces} bars, ${kg2(b.kg)} kg`]].map(([k, v]) => (
            <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </header>

      <section className="grid gap-4">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="grid gap-3">
            <MouldViewer ref={viewer} block={b} step={step} measurements={measurements} />
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" type="button" disabled={step === 0} onClick={() => go(step - 1)}>← Previous</button>
              <button className="btn" type="button" disabled={step === STEPS.length - 1} onClick={() => go(step + 1)}>Next step →</button>
              <span className="flex-1" />
              <span className="text-muted" data-testid="step-count">{step + 1} / {STEPS.length}</span>
              <button className={"btn " + (measurements ? "btn-primary" : "")} type="button" aria-pressed={measurements} onClick={() => setMeasurements(v => !v)}>Measurements</button>
              <button className="btn" type="button" onClick={() => viewer.current?.resetView()}>Reset view</button>
            </div>
          </div>
          <ol ref={stepList} className="relative flex gap-1 overflow-x-auto pb-1 lg:max-h-[clamp(380px,62vh,640px)] lg:flex-col lg:overflow-y-auto lg:pb-0" aria-label="Steps" data-testid="steps">
            {STEPS.map((st, i) => (
              <li key={i} className="flex-none">
                <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined}
                  className={"flex min-h-11 w-full items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-left text-[15px] " + (i === step ? "border-ink bg-ink text-bg" : "border-line bg-panel hover:border-muted")}>
                  <b className={"grid h-6.5 w-6.5 flex-none place-items-center rounded-full text-sm " + (st.hold ? "bg-accent text-white" : i === step ? "bg-bg text-ink" : "bg-bg")}>{i + 1}</b>{st.title}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="card grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-x-7 gap-y-4" data-testid="step-card">
          <div>
            <div className="text-2xl font-semibold leading-tight"><span className="mr-2.5 text-accent">{step + 1}</span>{s.title}</div>
            <p className="mt-1.5 text-sm text-muted">Kit: {s.kit}</p>
          </div>
          <div><h3 className="mb-2 font-semibold">Do</h3><ul className="list-disc pl-5">{s.todo.map((t, i) => <li key={i} className="mb-1">{fill(t, b)}</li>)}</ul></div>
          <div><h3 className="mb-2 font-semibold">Check</h3><ul className="pl-5">{s.check.map((t, i) => <li key={i} className="mb-1 list-['✓__'] marker:font-bold marker:text-accent">{fill(t, b)}</li>)}</ul></div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">Mould kit — one block</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] gap-x-9 gap-y-6">
          <div>
            <div className="overflow-x-auto"><table className="plan" data-testid="kit">
              <thead><tr><th>Item</th><th className="n">Qty</th><th>Size and build</th></tr></thead>
              <tbody>{kit(b).map(r => <tr key={r.item}><td><b>{r.item}</b></td><td className="n">{r.qty}</td><td>{r.build}</td></tr>)}</tbody>
            </table></div>
            <p className="mt-2.5 text-sm text-muted">Shutters are custom steel. Off-the-shelf magnetic sideforms stop around 200 high (Reid Swiftform: 150, 175, 200), so 350 and 600 deep blocks need taller steel shutters with magnet adapters.</p>
          </div>
          <div className="card">
            <h3 className="mb-2 font-semibold">Will the magnets hold? Indicative check</h3>
            <div data-testid="magnet-check">{magnetCheck(b).rows.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-line py-1.5"><span>{k}</span><b className="ml-auto text-right tabular-nums">{v}</b></div>)}</div>
            <p className="mt-2.5 text-sm text-muted">Assumes full liquid pressure (25 kN/m³ × depth), 1,350–1,800 kg push-button magnets and steel-on-steel friction of 0.2 for sliding. Keep release agent off the magnet zones. Ask the magnet supplier for the sliding capacity with their adapter, and have the mould checked as temporary works.</p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">Mould drawings — measured</h2>
        <p className="mb-3.5 text-sm text-muted">All sizes in mm. The inside of the mould is the block itself: <b className="text-ink">{b.L} × {b.W} × {b.H}</b>, so it holds <b className="text-ink">{gross(b).toFixed(3)} m³</b> of concrete gross, <b className="text-ink">{net(b).toFixed(3)} m³</b> net of the cage.</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] gap-x-9 gap-y-6">
          <div>
            <h3 className="mb-2 font-semibold">Plan</h3>
            <Drawing build={drawPlan} minHeight={430} testid="drawing-plan" />
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
              <Swatch color={INK.block}>Block (inside of mould)</Swatch><Swatch color={INK.shutter}>Shutters</Swatch><Swatch color={INK.magnet}>Magnets</Swatch><Swatch color={INK.bridge} dashed>Anchor bridge / pin jig</Swatch>
            </div>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Section A–A across the mould</h3>
            <Drawing build={drawSection} minHeight={430} testid="drawing-section" />
            <ol className="mt-2 grid list-decimal grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-4 gap-y-0.5 pl-5 text-xs text-muted">{SECTION_KEY.map(k => <li key={k}>{k}</li>)}</ol>
          </div>
          <div><h3 className="mb-2 font-semibold">Side shutter — outside face</h3><Drawing build={drawSide} minHeight={300} testid="drawing-side" /></div>
          <div><h3 className="mb-2 font-semibold">End shutter — outside face</h3><Drawing build={drawEnd} minHeight={300} testid="drawing-end" /></div>
        </div>
        <p className="mt-2.5 text-sm text-muted">Dark bars: 60 × 6 ribs. Grey plates: magnet adapters (100 wide). Orange: magnets in front of the shutter. Dashed: where the block face sits on the other side. Under each shutter, top row: rib positions; middle row: magnet positions; bottom row: overall length.</p>
        <h3 className="mb-2 mt-6 font-semibold">Shutter cut list — one mould</h3>
        <div className="overflow-x-auto"><table className="plan" data-testid="cut-list">
          <thead><tr><th>Part</th><th className="n">Qty</th><th>Size (mm)</th><th className="n">kg each</th><th className="n">kg total</th></tr></thead>
          <tbody>{cut.rows.map(r => <tr key={r.part}><td><b>{r.part}</b></td><td className="n">{r.qty}</td><td>{r.size}</td><td className="n">{r.kgEach.toFixed(1)}</td><td className="n">{(r.qty * r.kgEach).toFixed(1)}</td></tr>)}</tbody>
          <tfoot><tr><td>Total steel, one mould</td><td /><td /><td /><td className="n">{cut.total.toFixed(0)} kg</td></tr></tfoot>
        </table></div>
        <p className="mt-2.5 text-sm text-muted">Assembled, one side shutter weighs about {cut.sideKg.toFixed(0)} kg and one end shutter about {cut.endKg.toFixed(0)} kg. Steel at 7.85 kg per litre, RHS 75 × 50 × 3 at about 5.6 kg/m. Magnets and recess formers are bought in, not fabricated.</p>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">Bed planner — how fast can we make {plan.qty} blocks?</h2>
        <div className="mb-3.5 flex flex-wrap gap-x-4 gap-y-3">
          <label className="w-36"><span className="label">Bed length (m)</span><input className="input" type="number" min={4} max={40} step={0.5} value={bed.length} onChange={num("length", BED_DEFAULT.length)} data-testid="bed-length" /></label>
          <label className="w-36"><span className="label">Bed width (m)</span><input className="input" type="number" min={1.5} max={6} step={0.1} value={bed.width} onChange={num("width", BED_DEFAULT.width)} /></label>
          <label className="w-36"><span className="label">Number of beds</span><input className="input" type="number" min={1} max={6} step={1} value={bed.beds} onChange={num("beds", 1)} /></label>
          <label className="w-72"><span className="label">Days per cycle</span>
            <select className="input" value={bed.cycle} onChange={num("cycle", BED_DEFAULT.cycle)}>
              <option value={1}>1 — high-early mix, lift next day</option><option value={2}>2</option><option value={3}>3 — standard N32</option>
            </select>
          </label>
        </div>
        <div className="mb-4 mt-1.5 flex flex-wrap gap-x-9 gap-y-2.5 text-3xl font-semibold leading-none" data-testid="bed-kpis">
          {plan.lanes
            ? [[plan.lanes, "lanes per bed"], [plan.pours, "pours"], [plan.days, "working days"], ["≈ " + plan.weeks.toFixed(1), "weeks at 6 days"]].map(([v, k]) => <div key={k}>{v}<small className="mt-1 block text-xs font-normal text-muted">{k}</small></div>)
            : <div>—<small className="mt-1 block text-xs font-normal text-muted">bed too narrow for a {b.W} lane</small></div>}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] gap-x-9 gap-y-6">
          <div>
            <Drawing build={drawBed} minHeight={260} testid="drawing-bed" />
            <p className="mt-2.5 text-sm text-muted">Plan of one bed laid out for {b.id} ({b.L} along the lane). Grey: shutters and dividers; light: blocks.</p>
          </div>
          <div>
            <div className="overflow-x-auto"><table className="plan" data-testid="bed-plan">
              <thead><tr><th>Block</th><th className="n">Qty</th><th className="n">Per pour</th><th className="n">Pours</th><th className="n">m³ to order per pour</th></tr></thead>
              <tbody>{plan.rows.map(r => <tr key={r.id}><td><b>{r.id}</b></td><td className="n">{r.qty}</td><td className="n">{r.perPour}</td><td className="n">{r.pours || "—"}</td><td className="n">{r.m3.toFixed(1)}</td></tr>)}</tbody>
              <tfoot><tr><td>Total</td><td className="n">{plan.qty}</td><td /><td className="n">{plan.pours}</td><td /></tr></tfoot>
            </table></div>
            <p className="mt-2.5 text-sm text-muted">Blocks are cast in lanes {b.W} wide, with shared end dividers clamped to the side shutters. The 1-day cycle needs a mix that reaches {LIFT_MPA} MPa overnight; confirm with the concrete supplier and test cylinders before every lift.</p>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">Concrete inside the mould</h2>
        <div className="overflow-x-auto"><table className="plan" data-testid="concrete">
          <thead><tr><th>Block</th><th>Inside L × W × H (mm)</th><th className="n">Gross m³</th><th className="n">Steel displaced</th><th className="n">Net m³</th><th className="n">Order +5%</th><th className="n">Mass</th><th className="n">Qty</th><th className="n">Net total m³</th></tr></thead>
          <tbody>{blocks.map(d => (
            <tr key={d.id}><td><b>{d.id}</b></td><td>{d.L} × {d.W} × {d.H}</td><td className="n">{gross(d).toFixed(3)}</td><td className="n">{kg2(d.kg)} kg = {(d.kg / STEEL_KG_M3).toFixed(4)}</td><td className="n"><b>{net(d).toFixed(3)}</b></td><td className="n">{order(d).toFixed(2)}</td><td className="n">{mass(d).toFixed(2)} t</td><td className="n">{d.qty}</td><td className="n">{(net(d) * d.qty).toFixed(1)}</td></tr>
          ))}</tbody>
          <tfoot><tr><td>Total</td><td colSpan={6}>Order for all {plan.qty} blocks ≈ {plan.orderAll.toFixed(0)} m³</td><td className="n">{plan.qty}</td><td className="n">{plan.netAll.toFixed(1)}</td></tr></tfoot>
        </table></div>
        <p className="mt-2.5 text-sm text-muted">Gross = inside of the mould (length × width × depth). Net takes out the cage steel (cage mass ÷ {STEEL_KG_M3.toLocaleString("en-AU")} kg/m³); recess formers are too small to matter. Order adds 5% for spillage and the cylinders. From the drawings: N32 minimum, slump 80 ±15, lift at {LIFT_MPA} MPa, block lifting mass 2.1 t max. Mass at {CONCRETE_T_M3} t/m³ reinforced.</p>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">QA record for every block</h2>
        <ol className="list-decimal pl-5">
          {[["Mould", `length, ${b.W} width, depth, diagonals, magnets engaged, release on.`], ["Cage", "marks and bar count against the bar schedule, 50 cover on every face, cage tied square."], ["Cast-ins", "anchors at 300 min from the ends on the centreline, flush, middle top bar clear; pins 50 clear of reo."],
            ["Pour", "docket (grade, slump, time), cylinders taken, vibrated, top screeded, block ID and pour date marked."], ["Strip and lift", `cylinder result at or above ${LIFT_MPA} MPa before lifting, edges and faces checked, photos.`]].map(([k, v]) => <li key={k} className="mb-1.5 max-w-[80ch]"><b>{k}:</b> {v}</li>)}
        </ol>
        <p className="mt-2.5 text-sm text-muted">Log it in the panel QA module of the xreo-production app so each block has a pass/fail record and photos to hand to the client.</p>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-semibold">What we can offer the client</h2>
        <ol className="grid list-decimal grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] gap-x-14 gap-y-1.5 pl-5">
          {["Supply the finished blocks: XReo cage, steel moulds, N32 concrete, placing, vibrating, finishing and curing.", "Supply and set the cast-ins (2.5 t Swift anchors, galvanised R16 locator pins, earthing lugs) to the drawings, or set the client's own items.", "Sample block of each type first, cast from the approved sample cage, for the client's inspection before production.",
            "QA pack per block: cage check, pre-pour sign-off, concrete dockets, cylinder results, strip and lift records, photos.", `Blocks lifted only at ${LIFT_MPA} MPa, stored on bearers, and loaded for delivery by block ID.`, "Programme from the bed planner above, so the client can see the weekly output."].map(t => <li key={t} className="max-w-[80ch]">{t}</li>)}
        </ol>
      </section>

      <footer className="grid gap-1.5 border-t border-line pt-4 text-sm text-muted">
        <p><b className="text-ink">XReo Reinforcement</b> · 268 Evans Rd, Salisbury QLD · 07 3356 1717</p>
        <p>Based on the footing detail drawings and the client's block schedule; the cages are the sample cages of the <Link className="underline" href="/demo">demo</Link>. Magnet guidance: <a className="underline" href="https://cdn.amplifi.pattern.com/72d85cfa-1269-4731-9205-44008a7eec74" rel="noreferrer">Reid Swiftform catalogue</a>, <a className="underline" href="https://elematic.com/product-series/magnets" rel="noreferrer">Elematic magnets</a>. Indicative only; mould and lifting to be confirmed by the suppliers and the engineer.</p>
      </footer>
    </div>
  );
}
