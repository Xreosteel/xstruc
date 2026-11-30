"use client";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { STEPS, type Block } from "@/lib/production/footings";
import { createMouldScene, type MouldScene, type ViewName } from "./mould-scene";

export interface MouldViewerHandle { resetView(): void }

/**
 * The 3D view of a block being cast (mould-scene.ts) at one step, with its step box. Client-only: the scene is made
 * after mount and disposed on unmount; where WebGL is not available the page's written steps stand on their own.
 */
export function MouldViewer({ block, step, view, measurements, ref }: { block: Block; step: number; view: ViewName; measurements: boolean; ref?: Ref<MouldViewerHandle> }) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<MouldScene | null>(null);
  const [failed, setFailed] = useState(false);
  useImperativeHandle(ref, () => ({ resetView: () => scene.current?.resetView() }), []);

  useEffect(() => {
    let s: MouldScene;
    try { s = createMouldScene(box.current!); } catch { setFailed(true); return; }
    scene.current = s;
    (window as unknown as { xstrucMould?: MouldScene }).xstrucMould = s;   // handle for the browser tests
    return () => { s.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.setBlock(block); }, [block]);
  useEffect(() => { scene.current?.setStep(step); }, [step, block]);
  useEffect(() => { scene.current?.setView(view); }, [view]);
  useEffect(() => { scene.current?.setMeasurements(measurements); }, [measurements]);

  const st = STEPS[step];
  return (
    <div className="relative h-[clamp(400px,64vh,660px)] overflow-hidden border border-[#9aa3ad] bg-[#e4e8ec] text-[#1b2026]">
      <div ref={box} className="absolute inset-0" data-testid="mould-viewer" />
      {failed && <div className="absolute inset-0 grid place-items-center p-6 text-center">The 3D view could not load here. Every step is written out below.</div>}
      <div className={"pointer-events-none absolute left-3 top-3 grid border bg-white text-[#1b2026] " + (st.hold ? "border-[#b3261e]" : "border-[#1b2026]")} data-testid="step-badge">
        <div className={"px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] " + (st.hold ? "bg-[#b3261e] text-white" : "bg-[#1b2026] text-white")}>
          {st.hold ? `Step ${String(step + 1).padStart(2, "0")} · Hold point` : `Step ${String(step + 1).padStart(2, "0")} of ${STEPS.length}`}
        </div>
        <div className="max-w-[min(360px,70vw)] px-2.5 py-1 text-sm font-semibold uppercase tracking-[0.03em]">{st.title.replace(/ — hold point$/i, "")}</div>
      </div>
      <div className="pointer-events-none absolute right-3 top-3 hidden text-[11px] md:block uppercase tracking-[0.08em] text-[#4a535d]">{view === "iso" ? "Isometric" : view === "plan" ? "Plan" : view === "side" ? "Side elevation" : "End elevation"} · orthographic · <span className="normal-case">mm</span></div>
    </div>
  );
}
