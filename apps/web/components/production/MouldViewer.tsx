"use client";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { STEPS, type Block } from "@/lib/production/footings";
import { createMouldScene, type MouldScene } from "./mould-scene";

export interface MouldViewerHandle { resetView(): void }

/**
 * The 3D view of a block being cast (mould-scene.ts) at one step, with its badge. Client-only: the scene is made
 * after mount and disposed on unmount; where WebGL is not available the page's written steps stand on their own.
 */
export function MouldViewer({ block, step, measurements, ref }: { block: Block; step: number; measurements: boolean; ref?: Ref<MouldViewerHandle> }) {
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
  useEffect(() => { scene.current?.setMeasurements(measurements); }, [measurements]);

  const hold = STEPS[step].hold;
  return (
    <div className="relative h-[clamp(380px,62vh,640px)] overflow-hidden rounded-lg border border-line bg-bg">
      <div ref={box} className="absolute inset-0" data-testid="mould-viewer" />
      {failed
        ? <div className="absolute inset-0 grid place-items-center p-6 text-center text-muted">The 3D view could not load here. Every step is written out below.</div>
        : <div className="pointer-events-none absolute bottom-2 right-3 text-xs text-muted">Drag to rotate · scroll or pinch to zoom</div>}
      <div className={"absolute left-3 top-3 rounded px-3 py-1.5 text-sm font-semibold " + (hold ? "bg-accent text-white" : "bg-ink text-bg")} data-testid="step-badge">
        {hold ? `Step ${step + 1} · HOLD POINT` : `Step ${step + 1} of ${STEPS.length}`}
      </div>
    </div>
  );
}
