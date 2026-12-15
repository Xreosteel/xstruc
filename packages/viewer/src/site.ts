// The 3D site (#47): several elements placed on one ground, each drawn finished (bars by layer, translucent concrete,
// cast-ins) and labelled. Click an element to select it; drag it over the ground to move it (snapped to 100 mm);
// a drop from outside the canvas asks where on the ground it landed. Framework-free; apps/web wraps it in React.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import type { SceneData } from "./scene-data.ts";
import { prismMesh, segmentsMesh } from "./viewer.ts";
import { footprint, snap, type Place } from "./site-data.ts";

export interface SiteItem { id: string; label: string; sub?: string; data: SceneData; place: Place }
export interface SiteOptions {
  background?: string;
  onSelect?: (id: string | null) => void;
  /** An element dragged to a new place (called once, when the drag ends). */
  onMove?: (id: string, place: Place) => void;
}
export interface Site {
  setItems(items: SiteItem[]): void;
  select(id: string | null): void;
  /** The ground point (mm, site plan) under a screen point, or null when the pointer is above the horizon. */
  groundAt(clientX: number, clientY: number): [number, number] | null;
  /** Where an element's middle is drawn on screen (client px), for tests and tooltips. */
  screenOf(id: string): { x: number; y: number } | null;
  frame(): void;
  view(kind: "iso" | "plan"): void;
  items(): { id: string; place: Place }[];
  dispose(): void;
}

export function createSite(container: HTMLElement, opts: SiteOptions = {}): Site {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(new THREE.Color(opts.background || "#11151a"));
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  const labels = new CSS2DRenderer();
  labels.domElement.style.position = "absolute"; labels.domElement.style.inset = "0"; labels.domElement.style.pointerEvents = "none";
  container.appendChild(labels.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(30, 50, 20); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;   // stay above the ground
  // the ground: a grid of 1 m squares with 5 m lines, and an invisible plane for the pointer
  const grid = new THREE.GridHelper(200, 200, 0x3a4652, 0x232b33); grid.position.y = -0.002; scene.add(grid);
  const major = new THREE.GridHelper(200, 40, 0x4a5866, 0x4a5866); major.position.y = -0.001; scene.add(major);
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  type Live = { item: SiteItem; group: THREE.Group; hit: THREE.Mesh; tag: CSS2DObject; dispose: { dispose(): void }[] };
  let live: Live[] = [], selected: string | null = null, box: THREE.BoxHelper | null = null, framed = false;
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const resize = () => {
    const w = container.clientWidth || 800, h = container.clientHeight || 500;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + "px"; renderer.domElement.style.height = h + "px";
    camera.aspect = w / h; camera.updateProjectionMatrix(); labels.setSize(w, h);
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(container); resize();

  const toGroup = (g: THREE.Object3D, at: Place) => { g.position.set(at.x / 1000, 0, -at.y / 1000); g.rotation.set(0, (at.rot * Math.PI) / 180, 0); };
  function build(item: SiteItem): Live {
    const d = item.data, group = new THREE.Group(), dispose: { dispose(): void }[] = [];
    const conc = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    dispose.push(conc);
    for (const p of d.concrete) { const m = prismMesh(p, conc); dispose.push(m.geometry); group.add(m); }
    for (const id of d.order) {
      const L = d.layers[id]; if (!L || !L.segments.length) continue;
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.color), roughness: 0.55, metalness: 0.2 });
      dispose.push(mat); group.add(segmentsMesh(L.segments, mat));
    }
    if (d.castins.length) { const mat = new THREE.MeshStandardMaterial({ color: 0xc9d1da, roughness: 0.3, metalness: 0.7 }); dispose.push(mat); group.add(segmentsMesh(d.castins.map(c => ({ a: c.a, b: c.b, r: c.r, bar: -1 })), mat)); }
    // a hit box over the element's bounds: cheap to point at, and what a drag grabs
    const [mn, mx] = [d.bounds.min, d.bounds.max];
    const hg = new THREE.BoxGeometry(Math.max(0.05, mx[0] - mn[0]), Math.max(0.05, mx[1] - mn[1]), Math.max(0.05, mx[2] - mn[2]));
    hg.translate((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2); dispose.push(hg);
    const hit = new THREE.Mesh(hg, hitMat); hit.userData.id = item.id; group.add(hit);
    const el = document.createElement("div");
    el.className = "xs-site-tag"; el.dataset.id = item.id;
    Object.assign(el.style, { padding: "2px 7px", borderRadius: "4px", border: "1px solid #5b6672", color: "#e8edf2", font: "500 12px system-ui, sans-serif", background: "rgba(17,21,26,0.85)", whiteSpace: "nowrap", textAlign: "center", lineHeight: "1.25" });
    el.innerHTML = "";
    const t1 = document.createElement("div"); t1.textContent = item.label; el.appendChild(t1);
    if (item.sub) { const t2 = document.createElement("div"); t2.textContent = item.sub; Object.assign(t2.style, { font: "500 10px ui-monospace, monospace", color: "#9aa7b4" }); el.appendChild(t2); }
    const tag = new CSS2DObject(el); tag.position.set((mn[0] + mx[0]) / 2, mx[1] + 0.4, (mn[2] + mx[2]) / 2); group.add(tag);
    toGroup(group, item.place);
    scene.add(group);
    return { item, group, hit, tag, dispose };
  }
  function drop(l: Live) { l.tag.element.remove(); scene.remove(l.group); l.dispose.forEach(d => d.dispose()); }
  function setItems(items: SiteItem[]) {
    // rebuild what changed (new data or a new element); keep what did not, moving it if its place changed
    const next: Live[] = [];
    for (const it of items) {
      const old = live.find(l => l.item.id === it.id);
      if (old && old.item.data === it.data && old.item.label === it.label && old.item.sub === it.sub) { old.item = it; toGroup(old.group, it.place); next.push(old); }
      else { if (old) drop(old); next.push(build(it)); }
    }
    for (const l of live) if (!next.includes(l)) drop(l);
    live = next;
    highlight();
    if (!framed && live.length) { frame(); framed = true; }
  }
  function highlight() {
    if (box) { scene.remove(box); box.geometry.dispose(); box = null; }
    for (const l of live) l.tag.element.style.borderColor = l.item.id === selected ? "#f0c050" : "#5b6672";
    const l = live.find(x => x.item.id === selected);
    if (l) { l.group.updateMatrixWorld(true); box = new THREE.BoxHelper(l.hit, 0xf0c050); scene.add(box); }
  }
  function worldBox() {
    const b = new THREE.Box3();
    for (const l of live) b.expandByObject(l.hit);
    return b;
  }
  function frame(kind: "iso" | "plan" = "iso") {
    const b = worldBox();
    if (b.isEmpty()) { camera.position.set(12, 10, 14); controls.target.set(0, 0, 0); controls.update(); return; }
    const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    const dir = (kind === "plan" ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(-0.8, 0.9, 1.1)).normalize();
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const r = 0.5 * Math.hypot(size.x, size.y, size.z) + 1;
    const dist = Math.max(r / t, r / (t * camera.aspect)) * 1.05;
    controls.target.copy(c); camera.position.copy(c).add(dir.multiplyScalar(dist));
    camera.near = Math.max(0.05, dist / 500); camera.far = dist * 20; camera.updateProjectionMatrix(); controls.update();
  }
  const ray = new THREE.Raycaster();
  const ndc = (x: number, y: number) => { const r = renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); };
  function groundAt(x: number, y: number): [number, number] | null {
    ray.setFromCamera(ndc(x, y), camera);
    const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return p ? [p.x * 1000, -p.z * 1000] : null;
  }
  function itemAt(x: number, y: number): Live | null {
    ray.setFromCamera(ndc(x, y), camera);
    const hits = ray.intersectObjects(live.map(l => l.hit), false);
    return hits.length ? live.find(l => l.hit === hits[0].object) ?? null : null;
  }
  // pointer: press on an element and drag to move it; a press without a drag selects (or clears on empty ground)
  let press: { x: number; y: number; l: Live | null; from: [number, number] | null; start: Place | null; moving: boolean } | null = null;
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const l = itemAt(e.clientX, e.clientY);
    press = { x: e.clientX, y: e.clientY, l, from: l ? groundAt(e.clientX, e.clientY) : null, start: l ? { ...l.item.place } : null, moving: false };
    if (l) { controls.enabled = false; renderer.domElement.setPointerCapture?.(e.pointerId); }
  };
  const onMoveP = (e: PointerEvent) => {
    if (!press) { renderer.domElement.style.cursor = itemAt(e.clientX, e.clientY) ? "grab" : ""; return; }
    if (!press.l || !press.from || !press.start) return;
    if (!press.moving && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;
    press.moving = true; renderer.domElement.style.cursor = "grabbing";
    const g = groundAt(e.clientX, e.clientY); if (!g) return;
    const place = { x: snap(press.start.x + g[0] - press.from[0]), y: snap(press.start.y + g[1] - press.from[1]), rot: press.start.rot };
    press.l.item = { ...press.l.item, place }; toGroup(press.l.group, place); box?.update();
  };
  const onUp = () => {
    if (!press) return;
    const p = press; press = null; controls.enabled = true; renderer.domElement.style.cursor = "";
    if (p.l && p.moving) { selected = p.l.item.id; highlight(); opts.onSelect?.(selected); opts.onMove?.(p.l.item.id, p.l.item.place); return; }
    selected = p.l ? p.l.item.id : null; highlight(); opts.onSelect?.(selected);
  };
  const cv = renderer.domElement;
  cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointermove", onMoveP); window.addEventListener("pointerup", onUp);
  let alive = true, raf = 0;
  const loop = () => { if (!alive) return; controls.update(); box?.update(); renderer.render(scene, camera); labels.render(scene, camera); raf = requestAnimationFrame(loop); };
  loop();
  return {
    setItems,
    select(id) { selected = id; highlight(); },
    groundAt,
    screenOf(id) {
      const l = live.find(x => x.item.id === id); if (!l) return null;
      const b = new THREE.Box3().setFromObject(l.hit), c = b.getCenter(new THREE.Vector3()); c.y = 0;
      const p = c.project(camera), r = renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    },
    frame: () => frame("iso"),
    view: kind => frame(kind),
    items: () => live.map(l => ({ id: l.item.id, place: { ...l.item.place } })),
    dispose() {
      alive = false; cancelAnimationFrame(raf); ro?.disconnect();
      cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointermove", onMoveP); window.removeEventListener("pointerup", onUp);
      live.forEach(drop); live = []; controls.dispose(); renderer.dispose(); hitMat.dispose();
      grid.geometry.dispose(); major.geometry.dispose();
      renderer.domElement.remove(); labels.domElement.remove();
    }
  };
}
