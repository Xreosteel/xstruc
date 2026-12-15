// A drawing set → the elements it shows (#46e): every plan view in the set is read as what it draws. A plan with a
// ramp marked SLOPE n° (10° or more) is a pit; a plan whose section marks lead to sections with thickened edges is a
// pad on ground; any other plan is a floor (`readPlan`). Values typed for an element are passed by its id.
import type { Sheet } from "./sheet.ts";
import { linkSet, readLayout, viewSheet, type SetReading, type SetSheet } from "./set.ts";
import { readPlan, type Missing } from "./plan.ts";
import { readProfile } from "./section.ts";
import { readPad } from "./pad.ts";
import { looksLikePit, readPit } from "./pit.ts";

export interface SetPage { file: string; page: number; sheet: Sheet }
export interface SetElement {
  /** The sheet's number (or file) and the view: stable while the same set is read again. */
  id: string;
  kind: "pad" | "pit" | "floor";
  name: string;
  sheet: string;
  view: string;
  /** The sections read with it. */
  sections: string[];
  input: unknown | null;
  missing: Missing[];
  lines: string[];
  issues: { level: "error" | "check"; text: string }[];
  engine: { bars: number; kg: number; errors: string[] } | null;
}

const nameOf = (title: string) => {
  const t = title.replace(/\b(DRIVE THROUGH|REBAR|REINFORCEMENT|GENERAL ARRANGEMENT)\b/gi, "").replace(/\bPLAN\b.*$/i, "").replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : "Element";
};

export function readSetElements(pages: SetPage[], values: Record<string, Record<string, number | string>> = {}): { set: SetReading; elements: SetElement[]; layouts: SetSheet[] } {
  const layouts = pages.map(p => readLayout(p.sheet, p.file));
  const set = linkSet(layouts);
  const key = (L: SetSheet) => L.number ?? L.file + " p" + L.page;
  const elements: SetElement[] = [];
  layouts.forEach((L, k) => {
    if (L.kind !== "plan") return;   // layouts and setting-out sheets show elements, but are not their plans
    for (const pv of L.views.filter(v => v.kind === "plan")) {
      const id = key(L) + "/" + pv.id, vs = viewSheet(pages[k].sheet, pv), vals = values[id] ?? {};
      const title = L.title[L.title.length - 1] ?? pv.title;
      const away = set.links.filter(l => l.from.sheet === key(L) && !l.to).map(l => /drawn on sheet ([^\s,]+)/.exec(l.text)?.[1]).filter(Boolean);
      const base = { id, sheet: key(L), view: pv.id, name: nameOf(title) };
      if (looksLikePit(vs)) {
        const r = readPit(vs, vals, { name: base.name, missingSheet: away.length ? "sheet " + [...new Set(away)].join(", ") : undefined });
        elements.push({ ...base, kind: "pit", sections: [], input: r.input, missing: r.missing, lines: r.lines, issues: r.issues, engine: r.engine && { bars: r.engine.bars, kg: r.engine.kg, errors: r.engine.errors } });
        continue;
      }
      // the sections its marks lead to; with thickened edges, a pad
      const sections = set.links.filter(l => l.from.sheet === key(L) && l.to).flatMap(l => {
        const j = layouts.findIndex(x => key(x) === l.to!.sheet), sv = layouts[j]?.views.find(v => v.id === l.to!.view);
        if (!sv || sv.kind !== "section") return [];
        const profile = readProfile(viewSheet(pages[j].sheet, sv));
        return profile ? [{ name: "Section " + l.from.letter + " (" + l.to!.sheet + ")", profile }] : [];
      });
      const plan = readPlan(vs, { values: vals, name: base.name });
      if (sections.some(s => s.profile.ends.some(e => e.depth > 50))) {
        const r = readPad(plan, sections, vals);
        const input = r.input ? { ...r.input, name: base.name } : null;
        elements.push({ ...base, kind: "pad", sections: sections.map(s => s.name), input, missing: r.missing, lines: r.lines, issues: r.issues, engine: r.engine && { bars: r.engine.bars, kg: r.engine.kg, errors: r.engine.errors } });
        continue;
      }
      elements.push({ ...base, kind: "floor", sections: [], input: plan.input, missing: plan.missing, lines: plan.steps.map(s => s.n + " " + s.title + ": " + s.lines.join("; ")), issues: plan.issues.map(i => ({ level: i.level, text: i.text })), engine: plan.engine && { bars: plan.engine.bars, kg: plan.engine.kg, errors: plan.engine.errors } });
    }
  });
  return { set, elements, layouts };
}
