"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildModel, type ElementInput, type Model } from "@xstruc/engine";
import { centredAt, footprint, freeSpot, sceneData, siteBox, type Box2, type Place, type SceneData, type SiteItem } from "@xstruc/viewer";
import { addElement, findProject, KIND_NAME, placeElement, removeElement, removeProject, updateElement, type Kind, type LocalElement } from "@/lib/local-jobs";
import { start, STARTS } from "@/lib/examples";
import { summarise } from "@/lib/engine-run";
import { newId, useLocalJobs } from "@/components/useLocalJobs";
import { SiteView } from "@/components/local/SiteView";
import { ElementForm } from "@/components/local/ElementForm";
import { JobSchedule } from "@/components/JobSchedule";

type Built = { inputs: ElementInput; model: Model; data: SceneData; foot: Box2 };
const build = (inputs: ElementInput): Built => { const model = buildModel(inputs); const data = sceneData(model); return { inputs, model, data, foot: footprint(data) }; };
const kgText = (v: number) => (v < 1000 ? v.toLocaleString("en-AU", { maximumFractionDigits: 1 }) : Math.round(v).toLocaleString("en-AU")) + " kg";

/**
 * A project as a 3D site (#47): a palette of elements to drag onto the ground (or click to add), each element placed,
 * moved by dragging and turned; the selected one edited in a form with its bars rebuilt as you type; one schedule for
 * the job. Drawings imported into the project land on the site too.
 */
export function LocalProject({ id }: { id: string }) {
  const router = useRouter();
  const { data, change } = useLocalJobs();
  const [note, setNote] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const cache = useRef(new Map<string, Built>());
  const p = data ? findProject(data, id) : null;

  // each element built once per version of its inputs
  const built = useMemo(() => {
    const out = new Map<string, Built>();
    for (const e of p?.elements ?? []) {
      const old = cache.current.get(e.id);
      out.set(e.id, old && old.inputs === e.inputs ? old : build(e.inputs));
    }
    cache.current = out;
    return out;
  }, [p?.elements]);
  // elements with no place yet (made before the site, or imported) are set out in a row and the places kept
  const places = useMemo(() => {
    const m = new Map<string, Place>(), boxes: Box2[] = [];
    for (const e of p?.elements ?? []) if (e.place) { m.set(e.id, e.place); boxes.push(siteBox(built.get(e.id)!.foot, e.place)); }
    for (const e of p?.elements ?? []) if (!e.place) { const at = freeSpot(built.get(e.id)!.foot, boxes); m.set(e.id, at); boxes.push(siteBox(built.get(e.id)!.foot, at)); }
    return m;
  }, [p?.elements, built]);
  useEffect(() => {
    const missing = (p?.elements ?? []).filter(e => !e.place);
    if (missing.length) change(d => missing.reduce((acc, e) => placeElement(acc, id, e.id, places.get(e.id)!), d));
  }, [p?.elements, places, change, id]);
  const items: SiteItem[] = useMemo(() => (p?.elements ?? []).map(e => {
    const b = built.get(e.id)!;
    return { id: e.id, label: e.name, sub: b.model.errors.length ? "not built: see the form" : b.model.bars.filter(x => !x.existing).length.toLocaleString("en-AU") + " bars · " + kgText(b.model.kg), data: b.data, place: places.get(e.id)! };
  }), [p?.elements, built, places]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!sel || (e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (e.key === "r" || e.key === "R") turn(sel);
      if (e.key === "Delete") del(sel);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });   // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <p className="text-muted">Opening…</p>;
  if (!p) return <div className="card">That project is not on this device. <Link className="underline" href="/">Back to projects</Link></div>;
  const now = () => new Date().toISOString();
  const nameFor = (kind: Kind, value: string) => {
    const base = value.startsWith("cage:") ? "Footing " + value.slice(5) : ({ floor: "Floor", panel: "Panel", pit: "Pit", pad: "Pad", cage: "Cage" } as Record<Kind, string>)[kind];
    const n = p.elements.filter(e => e.name === base || e.name.startsWith(base + " ")).length;
    return n ? base + " " + (n + 1) : base;
  };
  function add(value: string, at?: [number, number]) {
    const { kind, inputs } = start(value), b = build(inputs), eid = newId();
    const boxes = p!.elements.map(e => siteBox(built.get(e.id)!.foot, places.get(e.id)!));
    const place = at ? centredAt(b.foot, at) : freeSpot(b.foot, boxes);
    const err = change(d => addElement(d, id, { kind, name: nameFor(kind, value), inputs, place }, eid, now()));
    if (err) setNote(err); else { cache.current.set(eid, b); setSel(eid); }
  }
  function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { kind, inputs } = start(String(f.get("kind"))), eid = newId();
    const err = change(d => addElement(d, id, { kind, name: String(f.get("name")), inputs }, eid, now()));
    if (err) setNote(err); else router.push("/job/" + id + "/" + eid);
  }
  const move = (eid: string, place: Place) => { const err = change(d => placeElement(d, id, eid, place)); if (err) setNote(err); };
  function turn(eid: string) {
    const at = places.get(eid), b = built.get(eid); if (!at || !b) return;
    // turn a quarter about the element's middle, so it stays where it is on site
    const mid = siteBox(b.foot, at), c: [number, number] = [(mid.x0 + mid.x1) / 2, (mid.y0 + mid.y1) / 2];
    move(eid, centredAt(b.foot, c, (at.rot + 90) % 360));
  }
  function del(eid: string) { change(d => removeElement(d, id, eid)); setSel(null); }
  function edit(e: LocalElement, next: unknown) {
    const inputs = next as ElementInput, b = build(inputs);
    cache.current.set(e.id, b);
    const err = change(d => updateElement(d, id, e.id, { inputs, ...(b.model.errors.length ? {} : { summary: summarise(b.model) }) }, now()));
    if (err) setNote(err);
  }
  const chosen = p.elements.find(e => e.id === sel) ?? null, cb = chosen ? built.get(chosen.id)! : null;
  const parts = p.elements.map(e => ({ id: e.id, name: e.name, model: built.get(e.id)!.model })).filter(x => !x.model.errors.length);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Link href="/" className="text-sm text-muted">← Projects</Link>
          <h1 className="text-2xl font-semibold">{p.name}</h1>
          <div className="text-sm text-muted">{[p.jobNumber, p.site].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm" data-testid="site-total">{p.elements.length} element{p.elements.length === 1 ? "" : "s"} · {kgText(parts.reduce((s, x) => s + x.model.kg, 0))}</span>
          <Link className="btn btn-primary" href={"/job/" + id + "/import-set"}>Import a drawing set</Link>
          <Link className="btn" href={"/job/" + id + "/import"}>Import one plan</Link>
        </div>
      </div>
      {note && <p className="text-accent" role="alert">{note}</p>}
      <div className="grid gap-3 lg:grid-cols-[170px_minmax(0,1fr)_340px]">
        <aside className="grid content-start gap-2" data-testid="palette">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Drag onto the site</div>
          {STARTS.map(s => (
            <button key={s.value} type="button" draggable className="btn justify-start text-left" data-start={s.value}
              onDragStart={e => { e.dataTransfer.setData("application/x-xstruc-start", s.value); e.dataTransfer.effectAllowed = "copy"; }}
              onClick={() => add(s.value)} title="Drag onto the site, or click to add it beside the others">
              {s.label}
            </button>
          ))}
          <p className="text-xs text-muted">Each starts from its example; change it in the form.</p>
        </aside>
        <SiteView items={items} selected={sel} onSelect={setSel} onMove={move} onDropKind={(v, at) => add(v, at)} />
        <aside className="card grid content-start gap-3" data-testid="properties">
          {!chosen || !cb ? (
            <p className="text-sm text-muted">{p.elements.length ? "Click an element on the site to change it, drag it to move it." : "Drag an element from the left onto the site, or import the drawings."}</p>
          ) : (
            <>
              <div className="grid gap-1">
                <input className="input text-lg font-semibold" name="element-name" defaultValue={chosen.name} key={chosen.id}
                  onBlur={e => { const v = e.target.value.trim(); if (v && v !== chosen.name) change(d => updateElement(d, id, chosen.id, { name: v }, now())); }}
                  onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                <span className="text-sm text-muted">{KIND_NAME[chosen.kind]}</span>
              </div>
              <div className="font-mono text-sm" data-testid="selected-stats">{cb.model.errors.length ? "Not built" : cb.model.bars.filter(x => !x.existing).length.toLocaleString("en-AU") + " bars · " + cb.model.marks.length + " marks · " + kgText(cb.model.kg)}</div>
              {cb.model.errors.length > 0 && <ul className="grid gap-1 text-sm text-accent">{cb.model.errors.map((x, i) => <li key={i}>{x}</li>)}</ul>}
              <div className="flex flex-wrap gap-2">
                <button className="btn" type="button" onClick={() => turn(chosen.id)} title="R">Turn 90°</button>
                <Link className="btn" href={"/job/" + id + "/" + chosen.id}>Fixing steps and schedule</Link>
                <button className="btn" type="button" onClick={() => del(chosen.id)}>Delete</button>
              </div>
              <ElementForm kind={chosen.kind} inputs={chosen.inputs} onChange={next => edit(chosen, next)} />
              {cb.model.warnings.length > 0 && <details className="text-sm"><summary className="text-warn">To check ({cb.model.warnings.length})</summary><ul className="mt-1 grid gap-1">{cb.model.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
            </>
          )}
        </aside>
      </div>
      {parts.length > 0 && <section className="card"><h2 className="mb-2 font-semibold">Bar schedule · whole job</h2><JobSchedule parts={parts} /></section>}
      <div className="grid gap-2">
        {p.elements.map(e => (
          <Link key={e.id} href={"/job/" + id + "/" + e.id} className="card flex flex-wrap items-baseline gap-4 hover:border-muted">
            <span className="font-semibold">{e.name}</span>
            <span className="text-sm text-muted">{KIND_NAME[e.kind] ?? e.kind}</span>
            <span className="ml-auto font-mono text-sm text-muted">{e.summary ? e.summary.bars.toLocaleString("en-AU") + " bars · " + e.summary.kg.toLocaleString("en-AU") + " kg" : "not built yet"}</span>
          </Link>
        ))}
      </div>
      <form onSubmit={create} className="card grid max-w-xl gap-3">
        <h2 className="font-semibold">Add an element by name</h2>
        <label><span className="label">Name</span><input className="input" name="name" required placeholder="Level 1 floor, or P1" /></label>
        <label><span className="label">Kind</span>
          <select className="input" name="kind" defaultValue="floor">{STARTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </label>
        <button className="btn btn-primary w-fit" type="submit">Create</button>
      </form>
      <div>
        {!sure
          ? <button className="btn" type="button" onClick={() => setSure(true)}>Delete project</button>
          : <span className="flex flex-wrap items-center gap-2"><span className="text-accent">Delete {p.name} and its {p.elements.length} element(s) from this device?</span>
              <button className="btn" type="button" onClick={() => { change(d => removeProject(d, id)); router.push("/"); }}>Yes, delete</button>
              <button className="btn" type="button" onClick={() => setSure(false)}>Keep it</button></span>}
      </div>
    </div>
  );
}
