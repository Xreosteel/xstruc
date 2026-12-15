"use client";
import { useEffect, useRef } from "react";
import { createSite, type Place, type Site, type SiteItem } from "@xstruc/viewer";

/** The project's site in 3D: elements placed, picked and dragged; a palette item dropped on it lands where it is let go. */
export function SiteView({ items, selected, onSelect, onMove, onDropKind, onReady }: {
  items: SiteItem[]; selected: string | null;
  onSelect: (id: string | null) => void; onMove: (id: string, place: Place) => void;
  onDropKind: (start: string, at: [number, number]) => void; onReady?: (site: Site) => void;
}) {
  const box = useRef<HTMLDivElement>(null), site = useRef<Site | null>(null);
  const cb = useRef({ onSelect, onMove, onDropKind });
  cb.current = { onSelect, onMove, onDropKind };
  useEffect(() => {
    const s = createSite(box.current!, { onSelect: id => cb.current.onSelect(id), onMove: (id, p) => cb.current.onMove(id, p) });
    site.current = s; onReady?.(s);
    (window as unknown as { xstrucSite?: Site }).xstrucSite = s;   // for the browser tests
    return () => { s.dispose(); site.current = null; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { site.current?.setItems(items); }, [items]);
  useEffect(() => { site.current?.select(selected); }, [selected]);
  return (
    <div className="relative h-[560px] overflow-hidden rounded-md border border-line bg-[#11151a]" data-testid="site"
      onDragOver={e => { if (e.dataTransfer.types.includes("application/x-xstruc-start")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDrop={e => {
        const start = e.dataTransfer.getData("application/x-xstruc-start"); if (!start) return;
        e.preventDefault();
        const at = site.current?.groundAt(e.clientX, e.clientY);
        if (at) cb.current.onDropKind(start, at);
      }}>
      <div ref={box} className="absolute inset-0" />
      <div className="pointer-events-none absolute bottom-2 left-3 text-xs text-muted">Drag an element to move it · drag the ground to turn the view · scroll to zoom</div>
    </div>
  );
}
