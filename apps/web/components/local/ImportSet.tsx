"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { readPdf, readSetElements, type PdfJs, type SetPage } from "@xstruc/reader";
import type { ElementInput } from "@xstruc/engine";
import { addElement, findProject, KIND_NAME, type Kind } from "@/lib/local-jobs";
import { newId, useLocalJobs } from "@/components/useLocalJobs";

let pdfjsLoad: Promise<PdfJs> | null = null;
const loadPdfjs = () => (pdfjsLoad ??= import("pdfjs-dist/legacy/build/pdf.mjs").then(m => {
  (m as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return m as unknown as PdfJs;
}));
const KIND_OF: Record<string, Kind> = { pad: "pad", pit: "pit", floor: "floor" };
const SHEET_KIND: Record<string, string> = { plan: "Plan", sections: "Sections and details", "setting-out": "Setting out", layout: "Layout", schedule: "Schedule", other: "Other" };

/**
 * A whole drawing set: every PDF and page is read on this device (nothing is uploaded). The reader sorts the sheets
 * (number, title, views at their own scales), matches the section marks to their sections, and reads each plan as
 * what it draws: a pad with its sections, a pit, or a floor. What the drawings do not give is asked per element; each
 * element ready is added to the project and built in 3D.
 */
export function ImportSet({ pid }: { pid: string }) {
  const router = useRouter();
  const { data, change } = useLocalJobs();
  const [pages, setPages] = useState<SetPage[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, Record<string, number | string>>>({});
  const [added, setAdded] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);

  const reading = useMemo(() => (pages.length ? readSetElements(pages, values) : null), [pages, values]);

  async function readFiles(files: { name: string; bytes: Uint8Array }[]) {
    setError(null); setValues({}); setAdded({});
    const pdfjs = await loadPdfjs(), out: SetPage[] = [];
    try {
      for (const f of files) {
        if (!/\.pdf$/i.test(f.name)) { setError("Only PDF drawings are read in a set: " + f.name + " left out."); continue; }
        const doc = await (pdfjs as unknown as { getDocument: (o: object) => { promise: Promise<{ numPages: number; destroy?: () => void }> } }).getDocument({ data: f.bytes.slice(), verbosity: 0 }).promise;
        for (let p = 1; p <= doc.numPages; p++) {
          setBusy("Reading " + f.name + (doc.numPages > 1 ? ", page " + p + " of " + doc.numPages : "") + "…");
          out.push({ file: f.name, page: p, sheet: await readPdf(pdfjs, f.bytes.slice(), { page: p, scale: 1 }) });
        }
      }
      setPages(out);
    } catch (e) { setError("Could not read the drawings: " + (e as Error).message); }
    finally { setBusy(null); }
  }
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const fs = [...(e.target.files ?? [])]; e.target.value = "";
    if (fs.length) await readFiles(await Promise.all(fs.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));
  }
  async function sample() {
    const r = await fetch("/samples/example-drawing-set.pdf");
    if (!r.ok) { setError("The sample set is not available."); return; }
    await readFiles([{ name: "example-drawing-set.pdf", bytes: new Uint8Array(await r.arrayBuffer()) }]);
  }
  const set = (id: string, key: string, v: number | string) => setValues(all => ({ ...all, [id]: { ...(all[id] ?? {}), [key]: v } }));
  function add(id: string, open: boolean) {
    const e = reading?.elements.find(x => x.id === id);
    if (!e?.input) return;
    const eid = newId(), files = [...new Set(pages.map(p => p.file))];
    const err = change(d => addElement(d, pid, { kind: KIND_OF[e.kind], name: e.name, inputs: { ...(e.input as object), source: { files, sheet: e.sheet, read: new Date().toISOString() } } as unknown as ElementInput }, eid, new Date().toISOString()));
    if (err) { setError(err); return; }
    setAdded(a => ({ ...a, [id]: eid }));
    if (open) router.push("/job/" + pid + "/" + eid);
  }

  if (!data) return <p className="text-muted">Opening…</p>;
  const project = findProject(data, pid);
  if (!project) return <div className="card">That project is not on this device. <Link className="underline" href="/">Back to projects</Link></div>;

  return (
    <div className="grid gap-4">
      <div>
        <Link href={"/job/" + pid} className="text-sm text-muted">← {project.name}</Link>
        <h1 className="text-2xl font-semibold">Import a drawing set</h1>
        <p className="text-sm text-muted">Choose all the engineer&apos;s PDFs for the job at once (plans, sections, details, layouts). They are read on this device; nothing is uploaded. Each sheet is sorted by its title block, its views found at their own scales and its section marks matched to their sections; then each plan is read as what it draws (a pad on ground with its sections, a pit, or a floor). Anything the drawings do not say is asked for, never guessed.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" type="button" onClick={() => input.current?.click()}>Choose PDFs</button>
        <button className="btn" type="button" onClick={sample}>Try the sample set</button>
        <input ref={input} type="file" multiple accept=".pdf,application/pdf" className="hidden" onChange={pick} data-testid="set-files" />
        {busy && <span className="text-sm text-muted">{busy}</span>}
      </div>
      {error && <p className="text-accent" role="alert">{error}</p>}
      {reading && (
        <>
          <section className="card" data-testid="set-sheets">
            <h2 className="mb-2 font-semibold">Sheets ({reading.layouts.length})</h2>
            <div className="overflow-x-auto">
              <table className="sched">
                <thead><tr><th>Drawing</th><th>Title</th><th>Kind</th><th>Views (scale)</th></tr></thead>
                <tbody>{reading.layouts.map((L, i) => (
                  <tr key={i}><td>{L.number ?? L.file + " p" + L.page}{L.rev ? " rev " + L.rev : ""}</td><td>{L.title[L.title.length - 1] ?? ""}</td><td>{SHEET_KIND[L.kind]}</td>
                    <td>{L.views.map(v => (v.letter ? (v.kind === "detail" ? "Detail " : "Section ") + v.letter : v.title) + " 1:" + v.scale).join(" · ")}</td></tr>
                ))}</tbody>
              </table>
            </div>
            {reading.set.links.length > 0 && <ul className="mt-2 grid gap-0.5 text-sm text-muted">{reading.set.links.map((l, i) => <li key={i}>{l.to ? "✓ " : "! "}{l.text}</li>)}</ul>}
          </section>
          {!reading.elements.length && <p className="card">No plan in these drawings: choose the set with its plan sheets.</p>}
          {reading.elements.map(e => {
            const errors = e.issues.filter(i => i.level === "error"), checks = e.issues.filter(i => i.level === "check");
            return (
              <section key={e.id} className="card grid gap-3" data-testid="set-element">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h2 className="text-lg font-semibold">{e.name}</h2>
                  <span className="text-sm text-muted">{KIND_NAME[KIND_OF[e.kind]]} · from {e.sheet}{e.sections.length ? " with " + e.sections.join(", ") : ""}</span>
                  {e.engine && e.input ? <span className="ml-auto font-mono text-sm" data-testid="set-element-stats">{e.engine.bars.toLocaleString("en-AU")} bars · {e.engine.kg.toLocaleString("en-AU")} kg</span> : null}
                </div>
                <ul className="grid gap-0.5 text-sm text-muted">{e.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
                {e.missing.length > 0 && (
                  <div className="grid gap-2 rounded-md border border-warn p-3" data-testid="set-missing">
                    <div className="font-semibold">Not in the drawings: type these in</div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {e.missing.map(m => (
                        <label key={m.key} className="grid gap-1">
                          <span className="text-sm">{m.label}{m.unit ? " (" + m.unit + ")" : ""}</span>
                          {m.note && <span className="text-xs text-muted">{m.note}</span>}
                          {m.options ? (
                            <span className="flex flex-wrap gap-2">{m.options.map(o => <button key={String(o)} type="button" className="btn" onClick={() => set(e.id, m.key, o)}>{String(o)}</button>)}</span>
                          ) : (
                            <input className="input" name={e.id + ":" + m.key} inputMode={m.unit ? "numeric" : "text"}
                              onKeyDown={ev => { if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); }}
                              onBlur={ev => { const t = ev.target.value.trim(); if (!t) return; if (m.unit) { const n = parseFloat(t); if (n > 0) set(e.id, m.key, n); } else set(e.id, m.key, t.toUpperCase()); }} />
                          )}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                {errors.length > 0 && <ul className="grid gap-1 text-sm text-accent">{errors.map((i, k) => <li key={k}>{i.text}</li>)}</ul>}
                {checks.length > 0 && <details className="text-sm"><summary className="text-warn">To check ({checks.length})</summary><ul className="mt-1 grid gap-1">{checks.map((i, k) => <li key={k}>{i.text}</li>)}</ul></details>}
                <div className="flex flex-wrap items-center gap-2">
                  {added[e.id] ? (
                    <Link className="btn" href={"/job/" + pid + "/" + added[e.id]}>Added · open its 3D</Link>
                  ) : (
                    <>
                      <button className="btn btn-primary" type="button" disabled={!e.input} onClick={() => add(e.id, true)}>Add and open 3D</button>
                      <button className="btn" type="button" disabled={!e.input} onClick={() => add(e.id, false)}>Add to project</button>
                    </>
                  )}
                  {!e.input && <span className="text-sm text-muted">{e.missing.length ? "Fill in the values above first." : "Fix the errors first."}</span>}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
