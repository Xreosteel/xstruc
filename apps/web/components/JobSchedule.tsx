import type { Model } from "@xstruc/engine";

/** One schedule for the whole job: each element's marks under its name, its weight, and the job's total. */
export function JobSchedule({ parts }: { parts: { id: string; name: string; model: Model }[] }) {
  const kg = (v: number) => v.toLocaleString("en-AU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const total = parts.reduce((s, p) => s + p.model.kg, 0), bars = parts.reduce((s, p) => s + p.model.marks.reduce((n, m) => n + m.qty, 0), 0);
  return (
    <div className="overflow-x-auto" data-testid="job-schedule">
      <table className="sched">
        <thead><tr><th>Element</th><th>Mark</th><th>Size</th><th>Shape</th><th>Dims</th><th>Cut length</th><th>Qty</th><th>kg</th></tr></thead>
        {parts.map(p => (
          <tbody key={p.id}>
            {p.model.marks.map((m, i) => (
              <tr key={m.mark}><td>{i === 0 ? p.name : ""}</td><td>{m.mark}</td><td>{m.type + m.size}</td><td>{m.code}</td><td>{m.dimStr ?? ""}</td><td>{Math.round(m.len).toLocaleString("en-AU")}</td><td>{m.qty}</td><td>{kg(m.kg)}</td></tr>
            ))}
            <tr className="font-semibold"><td /><td colSpan={5}>{p.name}: {p.model.marks.length} marks</td><td>{p.model.marks.reduce((n, m) => n + m.qty, 0)}</td><td>{kg(p.model.kg)}</td></tr>
          </tbody>
        ))}
        <tfoot><tr><td>Job</td><td colSpan={5}>{parts.length} element{parts.length === 1 ? "" : "s"}</td><td>{bars.toLocaleString("en-AU")}</td><td data-testid="job-kg">{kg(total)}</td></tr></tfoot>
      </table>
    </div>
  );
}
