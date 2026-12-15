"use client";
import { useEffect, useState } from "react";
import { FORMS, getAt, setAt, shown, type Field } from "@/lib/forms";
import type { Kind } from "@/lib/local-jobs";

/** An element's inputs as a form: each change gives the whole new inputs object to `onChange`. */
export function ElementForm({ kind, inputs, onChange }: { kind: Kind; inputs: unknown; onChange: (next: unknown) => void }) {
  const sections = FORMS[kind] ?? [];
  return (
    <div className="grid gap-3" data-testid="element-form">
      {sections.map(sec => {
        const vis = sec.fields.filter(f => shown(inputs, sec.fields, f));
        if (!vis.length) return null;
        return (
          <fieldset key={sec.title} className="grid gap-2 border-t border-line pt-2">
            <legend className="pr-2 text-xs font-semibold uppercase tracking-wide text-muted">{sec.title}</legend>
            {vis.map(f => <FieldInput key={f.path + f.kind} f={f} inputs={inputs} onChange={onChange} />)}
          </fieldset>
        );
      })}
    </div>
  );
}

function FieldInput({ f, inputs, onChange }: { f: Field; inputs: unknown; onChange: (next: unknown) => void }) {
  const v = getAt(inputs, f.path);
  const set = (x: unknown) => onChange(setAt(inputs, f.path, x));
  if (f.kind === "group") return (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v != null} onChange={e => set(e.target.checked ? structuredClone(f.fallback) : null)} />{f.label}</label>
  );
  if (f.kind === "bool") return (
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={f.path} checked={!!v} onChange={e => set(e.target.checked)} />{f.label}</label>
  );
  if (f.kind === "select") return (
    <label className="grid gap-0.5"><span className="text-xs text-muted">{f.label}</span>
      <select className="input" name={f.path} value={String(v ?? "")} onChange={e => set(e.target.value)}>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </label>
  );
  return <TextLike f={f} v={v} set={set} />;
}

/** Text, numbers and lists: typed freely, taken on Enter or when the field is left. */
function TextLike({ f, v, set }: { f: Exclude<Field, { kind: "group" | "bool" | "select" }>; v: unknown; set: (x: unknown) => void }) {
  const show = (x: unknown) => (f.kind === "list" ? (Array.isArray(x) ? x.join(", ") : "") : x == null ? "" : String(x));
  const [text, setText] = useState(show(v));
  useEffect(() => { setText(show(v)); }, [v]);   // eslint-disable-line react-hooks/exhaustive-deps
  const take = () => {
    const s = text.trim();
    if (f.kind === "num") {
      if (!s && f.blank) return set(null);
      const n = Number(s); if (s && Number.isFinite(n)) set(n); else setText(show(v));
    } else if (f.kind === "list") {
      const ns = s.split(/[,\s]+/).filter(Boolean).map(Number);
      if (ns.length && ns.every(Number.isFinite)) set(ns); else setText(show(v));
    } else if (f.path === "cog") set(/^\d+(\.\d+)?$/.test(s) ? Number(s) : s);
    else set(f.kind === "area" ? text : s);
  };
  const unit = "unit" in f && f.unit ? " (" + f.unit + ")" : "";
  const hint = "hint" in f ? f.hint : undefined;
  return (
    <label className="grid gap-0.5"><span className="text-xs text-muted">{f.label}{unit}</span>
      {f.kind === "area"
        ? <textarea className="input min-h-20 font-mono text-xs" name={f.path} value={text} placeholder={hint} onChange={e => setText(e.target.value)} onBlur={take} />
        : <input className="input" name={f.path} value={text} placeholder={hint} inputMode={f.kind === "num" ? "decimal" : undefined} onChange={e => setText(e.target.value)} onBlur={take} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />}
    </label>
  );
}
