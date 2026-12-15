// @xstruc/reader: an engineer's slab plan → the engine's inputs, by rules (research/04, 05, 17). DXF now; PDF next.
export * from "./sheet.ts";
export { readDxf, decodeDxf, plainMtext, plainText, entityPoints } from "./dxf.ts";
export { readPlan, type PlanReading, type Found, type FoundKind, type Issue, type Missing, type StepReport, type ReadOptions } from "./plan.ts";
export { boxOf, type Box } from "./geom.ts";
export { readPdf, type PdfJs, type PdfOptions } from "./pdf.ts";
export { readProfile, type Profile } from "./section.ts";
export { readPad, type PadReading, type PadSection } from "./pad.ts";
export { readPit, looksLikePit, type PitReading } from "./pit.ts";
export { readLayout, linkSet, viewSheet, type SetSheet, type SetReading, type View, type ViewKind, type SheetKind, type Mark, type Link } from "./set.ts";
export { readSetElements, type SetElement, type SetPage } from "./elements.ts";
