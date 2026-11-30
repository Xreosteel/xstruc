"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BED_DEFAULT, BED_END, BLOCK_IDS, ITP, LIFT_STEP, STEPS, block as blockOf, cutList, fill, footprint, gross, kit, magnetCheck, magnets, mass, net, order, planBeds, STEEL_KG_M3, CONCRETE_T_M3, LIFT_MPA,
  type BedInput, type Block, type BlockId
} from "@/lib/production/footings";
import { bedSvg, endShutterSvg, naturalHeight, planSvg, sectionSvg, sideShutterSvg, SECTION_KEY } from "@/lib/production/drawings";
import { MouldViewer, type MouldViewerHandle } from "./MouldViewer";
import type { ViewName } from "./mould-scene";

const kg2 = (v: number) => v.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f1 = (v: number) => v.toLocaleString("en-AU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pad = (n: number) => String(n).padStart(2, "0");
const VIEWS: [ViewName, string][] = [["iso", "Iso"], ["plan", "Plan"], ["side", "Side"], ["end", "End"]];

/** A drawing sheet as wide as its box and as tall as the drawing wants at that width (within min and max), built
 *  again for its size so the text stays one size at any width. */
function Sheet({ build, natural, min, max, testid }: { build: (w: number, h: number) => string; natural: (w: number) => number; min: number; max: number; testid?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current!, measure = () => setW(el.clientWidth);
    const ro = new ResizeObserver(measure); ro.observe(el); measure();
    return () => ro.disconnect();
  }, []);
  const h = Math.round(Math.max(min, Math.min(max, w ? natural(w) : min)));
  const svg = useMemo(() => (w > 0 ? build(w, h) : ""), [build, w, h]);
  return <div ref={box} className="relative overflow-hidden bg-white" style={{ height: h }} data-testid={testid}><svg className="absolute inset-0 h-full w-full" dangerouslySetInnerHTML={{ __html: svg }} /></div>;
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return <section className="grid gap-4"><h2 className="sec"><span>{pad(n)}</span>{title}</h2>{children}</section>;
}

/**
 * The precast production plan for the sample footing blocks F1–F3, set out as an engineering document: the production
 * sequence in 3D with its method statement, the mould and shuttering, the mould drawings, the concrete, the bed layout
 * and programme, the inspection and test plan, and the scope of supply. Figures from lib/production/footings.ts.
 */
export function ProductionPlan() {
  const [id, setId] = useState<BlockId>("F1");
  const [step, setStep] = useState(0);
  const [measurements, setMeasurements] = useState(true);
  const [view, setView] = useState<ViewName>("iso");
  const [bed, setBed] = useState<BedInput>(BED_DEFAULT);
  const viewer = useRef<MouldViewerHandle>(null);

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

  const b: Block = useMemo(() => blockOf(id), [id]);
  const blocks = useMemo(() => BLOCK_IDS.map(blockOf), []);
  const plan = useMemo(() => planBeds(bed, blocks), [bed, blocks]);
  const row = plan.rows.find(r => r.id === id)!;
  const cut = useMemo(() => cutList(b), [b]);
  const mc = useMemo(() => magnetCheck(b), [b]);
  const s = STEPS[step], itp = ITP[step];
  const drawPlan = useCallback((w: number, h: number) => planSvg(b, w, h), [b]);
  const drawSection = useCallback((w: number, h: number) => sectionSvg(b, w, h), [b]);
  const drawSide = useCallback((w: number, h: number) => sideShutterSvg(b, w, h), [b]);
  const drawEnd = useCallback((w: number, h: number) => endShutterSvg(b, w, h), [b]);
  const drawBed = useCallback((w: number, h: number) => bedSvg(b, row, bed.length * 1000, bed.width * 1000, bed.gap, w, h), [b, row, bed]);
  const num = (key: "length" | "width" | "beds" | "cycle" | "gap", fallback: number) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBed(v => ({ ...v, [key]: e.target.value === "" ? fallback : Math.max(0, Number(e.target.value)) }));
  const setMoulds = (k: BlockId) => (e: React.ChangeEvent<HTMLInputElement>) => setBed(v => { const m = { ...v.moulds }; if (e.target.value === "") delete m[k]; else m[k] = Math.max(0, Math.round(Number(e.target.value))); return { ...v, moulds: m }; });
  const fp = footprint(b), mg = magnets(b);

  return (
    <article className="doc plan-page grid gap-12 px-4 py-6 sm:px-9 sm:py-9" data-testid="production">
      {/* the document's title block */}
      <header className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="grid content-start gap-3">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">XReo Reinforcement · Precast · Method statement, ITP and programme</div>
          <h1 className="text-[28px] font-bold uppercase leading-tight tracking-[0.03em]" data-testid="production-title">Precast footing {b.id} — {b.use}</h1>
          <p className="max-w-[70ch] text-[15px] text-muted">Casting a reinforced footing block on a steel bed in custom steel shutters held by shuttering magnets: the XReo cage on 50 chairs, lift anchors set from a bridge across the shutters, N32 concrete, lifted at {LIFT_MPA} MPa.</p>
          <nav className="no-print mt-1 flex flex-wrap items-center gap-2" aria-label="Footing type" data-testid="block-pick">
            <span className="label mb-0 mr-1">Block</span>
            {BLOCK_IDS.map(k => <button key={k} type="button" className={"btn " + (k === id ? "btn-primary" : "")} aria-current={k === id ? "page" : undefined} onClick={() => { location.hash = k.toLowerCase(); }}>{k}</button>)}
            <span className="flex-1" />
            <button type="button" className="btn" onClick={() => print()}>Print / PDF</button>
          </nav>
        </div>
        <dl className="kv text-sm" data-testid="production-meta">
          {[["Block", `${b.id} · ${b.L} × ${b.W} × ${b.H} mm`], ["Quantity", `${b.qty} blocks`], ["Cage", `${b.pieces} bars, ${kg2(b.kg)} kg`], ["Concrete", `N32 · ${gross(b).toFixed(3)} m³ · ${mass(b).toFixed(2)} t`],
            ["Mould", `${mg.total} magnets · ${cut.total.toFixed(0)} kg steel`], ["Lifting", `${b.anchors.length} × 2.5 t anchors · ${LIFT_MPA} MPa`], ["Bed", `${f1(bed.length)} × ${f1(bed.width)} m · ${row.perPour} × ${b.id} a pour`], ["Units", "mm unless noted"]].map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </header>

      <Section n={1} title="Production sequence">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_290px]">
          <div className="grid content-start gap-2">
            <MouldViewer ref={viewer} block={b} step={step} view={view} measurements={measurements} />
            <div className="no-print flex flex-wrap items-center gap-2">
              <button className="btn" type="button" disabled={step === 0} onClick={() => go(step - 1)}>← Prev</button>
              <button className="btn btn-primary" type="button" disabled={step === STEPS.length - 1} onClick={() => go(step + 1)}>Next step →</button>
              <span className="px-2 font-semibold tabular-nums" data-testid="step-count">{pad(step + 1)} / {STEPS.length}</span>
              <span className="flex-1" />
              <div className="flex" role="group" aria-label="View">
                {VIEWS.map(([v, t]) => <button key={v} className={"btn -ml-px " + (v === view ? "btn-primary" : "")} type="button" aria-pressed={v === view} onClick={() => { setView(v); viewer.current?.resetView(); }}>{t}</button>)}
              </div>
              <button className={"btn " + (measurements ? "btn-primary" : "")} type="button" aria-pressed={measurements} onClick={() => setMeasurements(v => !v)}>Dims</button>
            </div>
          </div>
          <ol className="flex overflow-x-auto border border-line lg:max-h-[clamp(400px,64vh,660px)] lg:flex-col lg:overflow-y-auto" aria-label="Steps" data-testid="steps">
            {STEPS.map((st, i) => (
              <li key={i} className="flex-none border-r border-line last:border-0 lg:border-b lg:border-r-0">
                <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined}
                  className={"flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-[14px] leading-snug " + (i === step ? "bg-ink text-bg" : "hover:bg-panel")}>
                  <b className="w-6 flex-none tabular-nums">{pad(i + 1)}</b><span className="flex-1">{st.title.replace(/ — hold point$/i, "")}</span>
                  {ITP[i].point === "H" && <span className="pt h" title="Hold point">H</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className="overflow-x-auto"><table className="dt" data-testid="step-card">
          <thead><tr><th className="w-12">Step</th><th>Activity</th><th>Method</th><th>Acceptance criteria</th><th>Resources</th><th className="w-12">Point</th></tr></thead>
          <tbody><tr>
            <td className="text-lg font-bold tabular-nums">{pad(step + 1)}</td>
            <td className="min-w-40 font-semibold">{s.title}</td>
            <td className="min-w-64"><ol className="list-decimal pl-4">{s.todo.map((t, i) => <li key={i} className="mb-1">{fill(t, b)}</li>)}</ol></td>
            <td className="min-w-48"><ul className="list-disc pl-4">{s.check.map((t, i) => <li key={i} className="mb-1">{fill(t, b)}</li>)}</ul></td>
            <td className="min-w-40">{s.kit}</td>
            <td><span className={"pt " + (itp.point === "H" ? "h" : "")}>{itp.point}</span></td>
          </tr></tbody>
        </table></div>
      </Section>

      <Section n={2} title="Mould and shuttering">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] gap-x-8 gap-y-6">
          <div>
            <h3 className="sub">Mould kit — one block</h3>
            <div className="overflow-x-auto"><table className="dt" data-testid="kit">
              <thead><tr><th>Item</th><th className="n">Qty</th><th>Size and build</th></tr></thead>
              <tbody>{kit(b).map(r => <tr key={r.item}><td className="font-semibold">{r.item}</td><td className="n">{r.qty}</td><td>{r.build}</td></tr>)}</tbody>
            </table></div>
            <p className="note mt-2">Shutters are custom steel. Off-the-shelf magnetic sideforms stop around 200 high (Reid Swiftform: 150, 175, 200), so 350 and 600 deep blocks need taller steel shutters with magnet adapters.</p>
          </div>
          <div>
            <h3 className="sub">Magnet restraint — indicative check</h3>
            <table className="dt" data-testid="magnet-check"><tbody>
              {mc.rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="n font-semibold">{v}</td></tr>)}
            </tbody></table>
            <p className="note mt-2">Full liquid pressure (25 kN/m³ × depth), 1,350–1,800 kg push-button magnets, steel-on-steel friction 0.2 for sliding. Keep release agent off the magnet zones. The magnet supplier confirms the sliding capacity with their adapter; the mould is checked as temporary works.</p>
          </div>
        </div>
        <div>
          <h3 className="sub">Shutter cut list — one mould</h3>
          <div className="overflow-x-auto"><table className="dt" data-testid="cut-list">
            <thead><tr><th>Part</th><th className="n">Qty</th><th>Size (mm)</th><th className="n">kg each</th><th className="n">kg total</th></tr></thead>
            <tbody>{cut.rows.map(r => <tr key={r.part}><td className="font-semibold">{r.part}</td><td className="n">{r.qty}</td><td>{r.size}</td><td className="n">{r.kgEach.toFixed(1)}</td><td className="n">{(r.qty * r.kgEach).toFixed(1)}</td></tr>)}</tbody>
            <tfoot><tr><td>Total steel, one mould</td><td /><td /><td /><td className="n">{cut.total.toFixed(0)} kg</td></tr></tfoot>
          </table></div>
          <p className="note mt-2">Assembled: one side shutter about {cut.sideKg.toFixed(0)} kg, one end shutter about {cut.endKg.toFixed(0)} kg. Steel at 7.85 kg per litre; RHS 75 × 50 × 3 at about 5.6 kg/m. Magnets and recess formers are bought in.</p>
        </div>
      </Section>

      <Section n={3} title="Mould drawings">
        <p className="note -mt-1">All dimensions in mm. The inside of the mould is the block: <b className="text-ink">{b.L} × {b.W} × {b.H}</b>, {gross(b).toFixed(3)} m³ gross, {net(b).toFixed(3)} m³ net of the cage. Section A–A draws the engine&apos;s lig and the bars it cuts.</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,500px),1fr))] gap-5">
          <Sheet build={drawPlan} natural={w => naturalHeight("plan", b, w)} min={300} max={560} testid="drawing-plan" />
          <div className="grid content-start gap-2">
            <Sheet build={drawSection} natural={w => naturalHeight("section", b, w)} min={260} max={560} testid="drawing-section" />
            <ol className="grid list-decimal grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-x-5 gap-y-0.5 pl-5 text-xs text-muted" aria-label="Key to section A–A">{SECTION_KEY.map(k => <li key={k}>{k}</li>)}<li className="list-none">Ties not shown in the section.</li></ol>
          </div>
          <Sheet build={drawSide} natural={w => naturalHeight("side", b, w)} min={220} max={420} testid="drawing-side" />
          <Sheet build={drawEnd} natural={w => naturalHeight("end", b, w)} min={220} max={420} testid="drawing-end" />
        </div>
      </Section>

      <Section n={4} title="Concrete">
        <div className="overflow-x-auto"><table className="dt" data-testid="concrete">
          <thead><tr><th>Block</th><th>Inside L × W × H</th><th className="n">Gross m³</th><th className="n">Steel displaced</th><th className="n">Net m³</th><th className="n">Order m³ (+5 %)</th><th className="n">Mass t</th><th className="n">Qty</th><th className="n">Net total m³</th></tr></thead>
          <tbody>{blocks.map(d => (
            <tr key={d.id} className={d.id === id ? "on" : ""}><td className="font-semibold">{d.id}</td><td>{d.L} × {d.W} × {d.H}</td><td className="n">{gross(d).toFixed(3)}</td><td className="n">{kg2(d.kg)} kg = {(d.kg / STEEL_KG_M3).toFixed(4)}</td><td className="n font-semibold">{net(d).toFixed(3)}</td><td className="n">{order(d).toFixed(2)}</td><td className="n">{mass(d).toFixed(2)}</td><td className="n">{d.qty}</td><td className="n">{(net(d) * d.qty).toFixed(1)}</td></tr>
          ))}</tbody>
          <tfoot><tr><td>Total</td><td colSpan={6}>Order for all {plan.qty} blocks ≈ {plan.orderAll.toFixed(0)} m³</td><td className="n">{plan.qty}</td><td className="n">{plan.netAll.toFixed(1)}</td></tr></tfoot>
        </table></div>
        <p className="note">Gross = inside of the mould. Net takes out the cage steel (cage mass ÷ {STEEL_KG_M3.toLocaleString("en-AU")} kg/m³); recess formers are too small to matter. Order adds 5 % for spillage and cylinders. From the drawings: N32 minimum, slump 80 ± 15, lift at {LIFT_MPA} MPa, block lifting mass 2.1 t max. Mass at {CONCRETE_T_M3} t/m³ reinforced.</p>
      </Section>

      <Section n={5} title="Bed layout and programme">
        <div className="no-print grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-x-4 gap-y-3">
          <label><span className="label">Bed length m</span><input className="input" type="number" min={4} max={120} step={0.5} value={bed.length} onChange={num("length", BED_DEFAULT.length)} data-testid="bed-length" /></label>
          <label><span className="label">Bed width m</span><input className="input" type="number" min={1} max={8} step={0.1} value={bed.width} onChange={num("width", BED_DEFAULT.width)} data-testid="bed-width" /></label>
          <label><span className="label">Beds</span><input className="input" type="number" min={1} max={10} step={1} value={bed.beds} onChange={num("beds", 1)} /></label>
          <label><span className="label">Days a pour</span>
            <select className="input" value={bed.cycle} onChange={num("cycle", BED_DEFAULT.cycle)}><option value={1}>1 · high early</option><option value={2}>2</option><option value={3}>3 · N32</option></select>
          </label>
          <label><span className="label">Gap mm</span><input className="input" type="number" min={0} max={1000} step={10} value={bed.gap} onChange={num("gap", BED_DEFAULT.gap)} data-testid="bed-gap" /></label>
          {BLOCK_IDS.map(k => <label key={k}><span className="label">{k} moulds</span><input className="input" type="number" min={0} step={1} placeholder="fill bed" value={bed.moulds?.[k] ?? ""} onChange={setMoulds(k)} data-testid={"moulds-" + k} /></label>)}
        </div>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] border border-ink" data-testid="bed-kpis">
          {[...plan.rows.map(r => [`${r.perPour}`, `${r.id} per pour`]), [`${plan.pourCount}`, "pours"], [`${plan.days}`, "working days"], [`≈ ${f1(plan.weeks)}`, "weeks at 6 days"]].map(([v, k]) => (
            <div key={k} className="flex flex-col-reverse border-b border-r border-line px-3 py-2"><dt className="mt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{k}</dt><dd className="text-[26px] font-bold leading-none tabular-nums">{v}</dd></div>
          ))}
        </dl>
        <Sheet build={drawBed} natural={w => naturalHeight("bed", b, w, [bed.length * 1000, bed.width * 1000])} min={190} max={520} testid="drawing-bed" />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] gap-x-8 gap-y-6">
          <div>
            <h3 className="sub">How each block fills the bed</h3>
            <div className="overflow-x-auto"><table className="dt" data-testid="bed-plan">
              <thead><tr><th>Block</th><th className="n">Qty</th><th>Laid</th><th className="n">Mould on bed</th><th className="n">Rows × along</th><th className="n">Bed holds</th><th className="n">Per pour</th></tr></thead>
              <tbody>{plan.rows.map(r => { const f = footprint(blocks.find(d => d.id === r.id)!); return (
                <tr key={r.id} className={r.id === id ? "on" : ""}><td className="font-semibold">{r.id}</td><td className="n">{r.qty}</td><td>{r.turn === "along" ? "lengthways" : "turned across"}</td><td className="n">{r.turn === "along" ? `${f.along} × ${f.across}` : `${f.across} × ${f.along}`}</td><td className="n">{r.lanes} × {r.perLane}</td><td className="n">{r.capacity}</td><td className="n font-semibold">{r.perPour}</td></tr>
              ); })}</tbody>
            </table></div>
            <p className="note mt-2">Each mould stands on the bed with its magnets: {b.id} takes {fp.along} × {fp.across}. {BED_END} clear at each end of the bed, 100 to its edges, the gap between moulds as set. A block turns across the bed when that holds more.</p>
          </div>
          <div>
            <h3 className="sub">Pour schedule</h3>
            <div className="overflow-x-auto"><table className="dt" data-testid="pours">
              <thead><tr><th>Pours</th><th>On the bed</th><th className="n">Blocks</th><th className="n">Order m³ a pour</th></tr></thead>
              <tbody>{plan.pours.map(p => <tr key={p.n}><td className="tabular-nums">{p.n === p.to ? p.n : `${p.n}–${p.to}`}</td><td>{p.items.map(it => `${it.count} × ${it.id}`).join(" + ")}</td><td className="n">{p.items.reduce((t, it) => t + it.count, 0)}</td><td className="n">{p.m3.toFixed(1)}</td></tr>)}</tbody>
              <tfoot><tr><td>{plan.pourCount}</td><td>{plan.days} working days at {bed.cycle} {bed.cycle === 1 ? "day" : "days"} a pour</td><td className="n">{plan.qty}</td><td /></tr></tfoot>
            </table></div>
            <p className="note mt-2">Moulds to fill the bed: {plan.moulds.map(m => `${m.count} × ${m.id} (${m.magnets} magnets)`).join(", ") || "none"}. Fewer moulds, fewer blocks a pour: enter what you have. A 1-day cycle needs a mix that reaches {LIFT_MPA} MPa overnight; confirm with the supplier and the cylinders.</p>
          </div>
        </div>
      </Section>

      <Section n={6} title="Inspection and test plan">
        <div className="overflow-x-auto"><table className="dt" data-testid="itp">
          <thead><tr><th className="w-12">Step</th><th>Activity</th><th>Acceptance criteria</th><th>Record</th><th className="w-12">Point</th></tr></thead>
          <tbody>{STEPS.map((st, i) => (
            <tr key={i} className={i === step ? "on" : ""}><td className="font-semibold tabular-nums">{pad(i + 1)}</td><td>{st.title.replace(/ — hold point$/i, "")}</td><td>{st.check.map(t => fill(t, b)).join("; ")}{i === LIFT_STEP ? `; cylinders ≥ ${LIFT_MPA} MPa` : ""}</td><td>{ITP[i].record}</td><td><span className={"pt " + (ITP[i].point === "H" ? "h" : "")}>{ITP[i].point}</span></td></tr>
          ))}</tbody>
        </table></div>
        <p className="note flex flex-wrap items-center gap-x-2 gap-y-1"><span className="pt h">H</span> Hold point: no further work until signed off. <span className="pt ml-3">R</span> Record: checked and recorded by the leading hand. Each block keeps its records and photos in the QA module of the xreo-production app, ready to hand to the client.</p>
      </Section>

      <Section n={7} title="Scope of supply">
        <ol className="grid list-decimal grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] gap-x-14 gap-y-1.5 pl-5">
          {["Supply the finished blocks: XReo cage, steel moulds, N32 concrete, placing, vibrating, finishing and curing.", "Supply and set the cast-ins (2.5 t Swift anchors, galvanised R16 locator pins, earthing lugs) to the drawings, or set the client's own items.", "Sample block of each type first, cast from the approved sample cage, for the client's inspection before production.",
            "QA pack per block: cage check, pre-pour sign-off, concrete dockets, cylinder results, strip and lift records, photos.", `Blocks lifted only at ${LIFT_MPA} MPa, stored on bearers, and loaded for delivery by block ID.`, "Programme from the bed layout above, so the client can see the weekly output."].map(t => <li key={t} className="max-w-[80ch]">{t}</li>)}
        </ol>
      </Section>

      <footer className="grid gap-1.5 border-t-2 border-ink pt-3 text-xs text-muted">
        <p><b className="text-ink">XReo Reinforcement</b> · 268 Evans Rd, Salisbury QLD · 07 3356 1717</p>
        <p>Based on the footing detail drawings and the client&apos;s block schedule; the cages are the sample cages of the <Link className="underline" href="/demo">demo</Link>. Magnet guidance: <a className="underline" href="https://cdn.amplifi.pattern.com/72d85cfa-1269-4731-9205-44008a7eec74" rel="noreferrer">Reid Swiftform catalogue</a>, <a className="underline" href="https://elematic.com/product-series/magnets" rel="noreferrer">Elematic magnets</a>. Mould, magnet and lifting figures are indicative, to be confirmed by the suppliers and the engineer.</p>
      </footer>
    </article>
  );
}
