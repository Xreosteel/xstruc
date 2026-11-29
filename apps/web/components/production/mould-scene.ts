// The 3D view of the /production page: one footing block being cast, step by step. The steel bed, the shutters with
// their magnets and adapters, the engine's cage on chairs (lowered in), the anchor bridges and pin jig, the concrete
// rising, the poly, then the stripped block lifted on its two anchors. Labels and measurements are drawn over the
// canvas each frame from the points in lib/production/footings.ts. Framework-free; MouldViewer.tsx wraps it.
//
// The mould's frame, in mm: x along the block from one end, y up from the bed, z across from one side. The engine's
// cage is x along, y across, z up, so its points are placed as (x, z, y).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { adapterHeight, bridgeLength, chairsAt, dims3, endRibs, hookHeight, labels, magnets, LIFT_STEP, MAGNET, OVERRUN, SHUTTER, STEPS, type Block, type Dim3, type Label, type P3 } from "@/lib/production/footings";

export interface MouldScene {
  setBlock(b: Block): void;
  setStep(step: number): void;
  setMeasurements(on: boolean): void;
  resetView(): void;
  /** What is drawn now, for the browser tests. */
  state(): { block: string; step: number; shown: string[]; bars: number; labels: number; dims: number };
  dispose(): void;
}

const BG = "#11151a";
const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
/** A bar's centreline as a curve with even speed along its length, so tube rings are evenly spaced round the bends. */
class Polyline extends THREE.Curve<THREE.Vector3> {
  pts: THREE.Vector3[]; acc: number[]; len: number;
  constructor(pts: THREE.Vector3[]) {
    super(); this.pts = pts; this.acc = [0];
    for (let i = 1; i < pts.length; i++) this.acc.push(this.acc[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.len = this.acc[this.acc.length - 1];
  }
  override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const d = t * this.len; let i = 1;
    while (i < this.acc.length - 1 && this.acc[i] < d) i++;
    const a = this.acc[i - 1], b = this.acc[i];
    return out.copy(this.pts[i - 1]).lerp(this.pts[i], b > a ? (d - a) / (b - a) : 0);
  }
}

export function createMouldScene(container: HTMLElement): MouldScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(new THREE.Color(BG));
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  container.appendChild(canvas);
  const NS = "http://www.w3.org/2000/svg";
  const dimLayer = document.createElementNS(NS, "svg");
  Object.assign(dimLayer.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", color: "#f2f4f8" });
  const labelLayer = document.createElement("div");
  Object.assign(labelLayer.style, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden" });
  container.append(dimLayer, labelLayer);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2500, 4500, 3000); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.8); fill.position.set(-3000, 1500, -2000); scene.add(fill);
  const camera = new THREE.PerspectiveCamera(32, 1, 10, 60000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12;

  const M = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.6, ...o });
  const mat = {
    bed: M("#3b4352", { metalness: 0.5, roughness: 0.45 }), shutter: M("#8d9aae", { metalness: 0.55, roughness: 0.4 }), magnet: M("#e07b22"), button: M("#20242c"),
    bridge: M("#c9a227", { metalness: 0.4 }), former: M("#d1452f", { roughness: 0.8 }), castin: M("#aab3bd", { metalness: 0.7, roughness: 0.3 }),
    concrete: M("#80858d", { roughness: 0.95, metalness: 0, transparent: true, opacity: 0.5 }), chair: M("#f2f2f2", { roughness: 0.8, metalness: 0 }),
    release: new THREE.MeshBasicMaterial({ color: "#f0b44c", transparent: true, opacity: 0.35, depthWrite: false }), chalk: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    poly: new THREE.MeshStandardMaterial({ color: "#111111", transparent: true, opacity: 0.55, roughness: 0.3, side: THREE.DoubleSide }), recess: new THREE.MeshBasicMaterial({ color: "#4a4f57" }),
    sling: M("#f2c230"), clutch: M("#2a2e35", { metalness: 0.7 })
  };
  const barMats = new Map<string, THREE.MeshStandardMaterial>();
  const box = (g: THREE.Group, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(mesh);
  };
  const cyl = (g: THREE.Group, a: P3, b: P3, r: number, m: THREE.Material, seg = 12) => {
    const A = V(a), B = V(b), dir = B.clone().sub(A), len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
    mesh.position.copy(A.add(B).multiplyScalar(0.5)); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); g.add(mesh);
  };

  let block: Block | null = null, step = 0, measure = true, world: THREE.Group | null = null;
  let G: Record<"bed" | "rel" | "mark" | "sides" | "ends" | "bridge" | "poly" | "rig" | "block" | "cage" | "conc" | "cast" | "formers" | "recess", THREE.Group> | null = null;
  let concrete: THREE.Mesh | null = null;
  let labelList: { el: HTMLSpanElement; at: THREE.Vector3 }[] = [], dimList: Dim3[] = [];
  const anim = { cage: 0, cageTo: 0, conc: 0, concTo: 0, lift: 0, liftTo: 0 };
  const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function build() {
    if (!block) return;
    const b = block, { L, W, H } = b, m = magnets(b), hp = adapterHeight(b), mo = SHUTTER + MAGNET.gap, far = mo + MAGNET.out;
    if (world) { scene.remove(world); world.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }
    world = new THREE.Group(); world.position.set(-L / 2, -H / 2, -W / 2); scene.add(world);
    const grp = (parent: THREE.Object3D = world!) => { const g = new THREE.Group(); parent.add(g); return g; };
    const blk = grp();
    G = { bed: grp(), rel: grp(), mark: grp(), sides: grp(), ends: grp(), bridge: grp(), poly: grp(), rig: grp(), block: blk, cage: grp(blk), conc: grp(blk), cast: grp(blk), formers: grp(blk), recess: grp(blk) };
    // the bed, the release on the footprint, the chalk lines
    box(G.bed, -700, L + 700, -30, 0, -700, W + 700, mat.bed);
    box(G.rel, 0, L, 0, 1.5, 0, W, mat.release);
    for (const z of [0, W]) box(G.mark, 0, L, 1, 3, z - 4, z + 4, mat.chalk);
    for (const x of [0, L]) box(G.mark, x - 4, x + 4, 1, 3, 0, W, mat.chalk);
    box(G.mark, 0, L, 1, 3, W / 2 - 2, W / 2 + 2, mat.chalk); box(G.mark, L / 2 - 2, L / 2 + 2, 1, 3, 0, W, mat.chalk);
    // side shutters: face plate, flanges, ribs at 400; a magnet, its adapter plate and brace at each position
    for (const [z0, s] of [[0, -1], [W, 1]]) {
      const z = (a: number) => z0 + s * a;
      box(G.sides, -OVERRUN, L + OVERRUN, 0, H, z(0), z(6), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, H - 6, H, z(6), z(SHUTTER), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, 0, 6, z(6), z(SHUTTER), mat.shutter);
      for (let x = -40; x <= L + 40; x += 400) box(G.sides, x - 3, x + 3, 0, H, z(6), z(SHUTTER), mat.shutter);
      for (const x of m.sideAt) {
        box(G.sides, x - MAGNET.along / 2, x + MAGNET.along / 2, 0, MAGNET.high, z(mo), z(far), mat.magnet); cyl(G.sides, [x, MAGNET.high, z(150)], [x, MAGNET.high + 40, z(150)], 12, mat.button);
        box(G.sides, x - 50, x + 50, 0, hp, z(SHUTTER), z(SHUTTER + 8), mat.shutter); cyl(G.sides, [x, MAGNET.high, z(170)], [x, hp, z(72)], 8, mat.shutter);
      }
    }
    // end shutters between them
    for (const [x0, s] of [[0, -1], [L, 1]]) {
      const x = (a: number) => x0 + s * a;
      box(G.ends, x(0), x(6), 0, H, 0, W, mat.shutter); box(G.ends, x(6), x(SHUTTER), H - 6, H, 0, W, mat.shutter);
      for (const z of endRibs(b)) box(G.ends, x(6), x(SHUTTER), 0, H, z - 3, z + 3, mat.shutter);
      for (const z of m.endAt) { box(G.ends, x(mo), x(far + 10), 0, MAGNET.high, z - 70, z + 70, mat.magnet); cyl(G.ends, [x(150), MAGNET.high, z], [x(150), MAGNET.high + 40, z], 12, mat.button); }
    }
    // the cage, from the engine: every bar along its drawn centreline
    for (const bar of b.bars) {
      let material = barMats.get(bar.layer);
      if (!material) { material = M(b.colors[bar.layer] ?? "#9aa7b4", { metalness: 0.35 }); barMats.set(bar.layer, material); }
      const curve = new Polyline(bar.path.map(p => new THREE.Vector3(p[0], p[2], p[1])));
      G.cage.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(curve.len / 14)), bar.r, 7, false), material));
    }
    // chairs under the ligs and wheel spacers on their legs travel with the cage
    for (const x of chairsAt(b)) for (const z of endRibs(b)) { const c = new THREE.Mesh(new THREE.ConeGeometry(22, 50, 4), mat.chair); c.position.set(x, 25, z); G.cage.add(c); }
    const n = b.ligX.length, at = H > 400 ? [b.ligX[1], b.ligX[n - 2]] : [b.ligX[2], b.ligX[Math.floor(n / 2)], b.ligX[n - 3]], leg = b.cover + 6;
    for (const x of at) for (const z of [leg, W - leg]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 8, 20), mat.chair); w.rotation.z = Math.PI / 2; w.position.set(x + 10, H / 2, z); G.cage.add(w); }
    for (const x of [leg, L - leg]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 8, 20), mat.chair); w.rotation.x = Math.PI / 2; w.position.set(x, H / 2, (b.across[1] ?? W * 0.29) + 14); G.cage.add(w); }
    // cast-ins from the engine (anchors, pins); a recess former and a bridge at each anchor; the pin jig
    for (const p of b.parts) cyl(G.cast, [p.a[0], p.a[2], p.a[1]], [p.b[0], p.b[2], p.b[1]], p.r, mat.castin, 16);
    const lap = (bridgeLength(b) - W) / 2;
    for (const x of b.anchors) {
      const former = new THREE.Mesh(new THREE.SphereGeometry(45, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat.former); former.position.set(x, H, W / 2); G.formers.add(former);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(45, 24), mat.recess); hole.rotation.x = -Math.PI / 2; hole.position.set(x, H + 1, W / 2); G.recess.add(hole);
      box(G.bridge, x - 38, x + 38, H, H + 50, -lap, W + lap, mat.bridge); cyl(G.bridge, [x, H, W / 2], [x, H + 40, W / 2], 6, mat.castin);
      for (const z of [-110, W + 110]) box(G.bridge, x - 45, x + 45, H - 60, H + 60, z - 12, z + 12, mat.bridge);
    }
    for (const p of b.pins) { box(G.bridge, p[0] - 25, p[0] + 25, H + 40, H + 52, -120, W + 120, mat.bridge); for (const z of [-90, W + 90]) box(G.bridge, p[0] - 25, p[0] + 25, H, H + 40, z - 10, z + 10, mat.bridge); }
    // concrete, scaled up from the bed as it is poured; the poly over it
    const cg = new THREE.BoxGeometry(L, H, W); cg.translate(L / 2, H / 2, W / 2);
    concrete = new THREE.Mesh(cg, mat.concrete); G.conc.add(concrete);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(L + 500, W + 500, 8, 4), mat.poly); sheet.rotation.x = -Math.PI / 2; sheet.position.set(L / 2, H + 60, W / 2); G.poly.add(sheet);
    // the lifting rig: a clutch on each anchor, two sling legs to the hook
    const hook: P3 = [L / 2, H + hookHeight(b), W / 2];
    for (const x of b.anchors) { const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 9, 10, 24), mat.clutch); ring.position.set(x, H + 30, W / 2); G.rig.add(ring); cyl(G.rig, [x, H + 55, W / 2], hook, 7, mat.sling); }
    const eye = new THREE.Mesh(new THREE.TorusGeometry(40, 12, 10, 24, Math.PI * 1.4), mat.clutch); eye.position.set(hook[0], hook[1] + 40, hook[2]); eye.rotation.z = Math.PI * 0.8; G.rig.add(eye);
    anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo;
  }

  let wasLift: boolean | null = null;
  function apply() {
    if (!block || !G) return;
    const s = STEPS[step].show, b = block, lifting = step === LIFT_STEP;
    if (wasLift !== lifting) frame();
    wasLift = lifting;
    G.rel.visible = !!s.rel && !s.strip; G.mark.visible = !!s.mark && !s.strip; G.sides.visible = !!s.sides && !s.strip; G.ends.visible = !!s.ends && !s.strip;
    G.cage.visible = !!s.cage; G.cast.visible = !!s.bridge || !!s.strip; G.formers.visible = !!s.bridge && !s.strip; G.bridge.visible = !!s.bridge && !s.strip;
    G.recess.visible = !!s.strip; G.poly.visible = !!s.poly; G.rig.visible = !!s.rig; G.conc.visible = !!s.conc;
    const wet = s.conc === "pour";
    mat.concrete.opacity = wet ? 0.5 : 1; mat.concrete.transparent = wet; mat.concrete.depthWrite = !wet; mat.concrete.needsUpdate = true;
    anim.cageTo = s.lift === "hover" ? b.H + 650 : 0; anim.concTo = s.conc ? 1 : 0; anim.liftTo = s.lift === "up" ? 400 : 0;
    if (wet && anim.conc > 0.95) anim.conc = 0;
    if (still()) { anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo; }
    const off = new THREE.Vector3(-b.L / 2, -b.H / 2, -b.W / 2);
    labelLayer.replaceChildren();
    labelList = labels(b, step).map((l: Label) => {
      const el = document.createElement("span");
      el.textContent = l.text; el.className = "xs-mould-label";
      Object.assign(el.style, { position: "absolute", transform: "translate(10px, -50%)", font: "600 13px/1.2 system-ui, sans-serif", background: "rgba(17,21,26,0.9)", color: "#e8edf2", border: "1px solid #2a333d", borderLeft: "3px solid #e5534b", borderRadius: "4px", padding: "4px 8px", whiteSpace: "nowrap" });
      labelLayer.appendChild(el);
      return { el, at: V(l.at).add(off) };
    });
    dimList = dims3(b, step);
  }

  function frame() {
    if (!block) return;
    const { L, W, H } = block, up = step === LIFT_STEP ? hookHeight(block) + 500 : 0, R = 0.5 * Math.hypot(L + 1400, W + 1400, H + 900 + up);
    const half = (camera.fov * Math.PI) / 360, dist = Math.max((R / Math.sin(half)) * 0.8, (R / Math.sin(Math.atan(Math.tan(half) * camera.aspect))) * 0.95);
    controls.target.set(0, H * 0.2 + up * 0.45, 0);
    camera.position.copy(new THREE.Vector3(0.75, 0.62, 0.95).normalize().multiplyScalar(dist)).add(controls.target);
    controls.update();
  }
  const resize = () => {
    const w = container.clientWidth || 800, h = container.clientHeight || 500;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(container); resize();

  /** The measurements and labels, placed where their points fall on screen. */
  function overlay() {
    if (!block) return;
    const b = block, w = container.clientWidth, h = container.clientHeight, off = new THREE.Vector3(-b.L / 2, -b.H / 2, -b.W / 2);
    const P = (p: P3, lifted?: boolean): [number, number] | null => { const v = V(p).add(off); if (lifted) v.y += anim.lift; v.project(camera); return v.z < 1 ? [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] : null; };
    const r = (v: number) => Math.round(v * 10) / 10;
    let g = "";
    if (measure) for (const d of dimList) {
      const o = d.off, A = P(d.a, d.lifted), B = P(d.b, d.lifted), A2 = P([d.a[0] + o[0], d.a[1] + o[1], d.a[2] + o[2]], d.lifted), B2 = P([d.b[0] + o[0], d.b[1] + o[1], d.b[2] + o[2]], d.lifted);
      if (!A || !B || !A2 || !B2) continue;
      const dx = B2[0] - A2[0], dy = B2[1] - A2[1], len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
      const tick = (p: [number, number]) => `<line x1="${r(p[0] - (ux - uy) * 5)}" y1="${r(p[1] - (uy + ux) * 5)}" x2="${r(p[0] + (ux - uy) * 5)}" y2="${r(p[1] + (uy + ux) * 5)}" stroke="currentColor" stroke-width="2"/>`;
      if (o[0] || o[1] || o[2]) g += `<line x1="${r(A[0])}" y1="${r(A[1])}" x2="${r(A2[0])}" y2="${r(A2[1])}" stroke="currentColor" stroke-opacity=".5"/><line x1="${r(B[0])}" y1="${r(B[1])}" x2="${r(B2[0])}" y2="${r(B2[1])}" stroke="currentColor" stroke-opacity=".5"/>`;
      g += `<line x1="${r(A2[0])}" y1="${r(A2[1])}" x2="${r(B2[0])}" y2="${r(B2[1])}" stroke="currentColor" stroke-width="1.4"/>` + tick(A2) + tick(B2);
      const rad = (ang * Math.PI) / 180, gx = r((A2[0] + B2[0]) / 2 + Math.sin(rad) * 10), gy = r((A2[1] + B2[1]) / 2 - Math.cos(rad) * 10);
      g += `<text x="${gx}" y="${gy}" transform="rotate(${r(ang)} ${gx} ${gy})" font-size="14" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="currentColor" style="stroke:${BG};stroke-width:4px;paint-order:stroke" font-family="inherit">${d.text}</text>`;
    }
    dimLayer.innerHTML = g;
    const placed: [number, number, number, number][] = [];
    for (const l of labelList) {
      const v = l.at.clone().project(camera);
      let x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      const ok = v.z < 1 && x > -20 && x < w - 40 && y > 10 && y < h - 10;
      l.el.style.display = ok ? "block" : "none";
      if (!ok) continue;
      x = Math.min(x, w - l.el.offsetWidth - 16);
      const ew = l.el.offsetWidth + 14, eh = l.el.offsetHeight + 4;
      for (let i = 0; i < 6; i++) { const hit = placed.find(q => x < q[0] + q[2] && x + ew > q[0] && y - eh / 2 < q[1] + q[3] / 2 && y + eh / 2 > q[1] - q[3] / 2); if (!hit) break; y = hit[1] + hit[3]; }
      placed.push([x, y, ew, eh]); l.el.style.left = x + "px"; l.el.style.top = y + "px";
    }
  }

  let raf = 0, last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const ease = (a: number, to: number, rate: number) => a + (to - a) * Math.min(1, dt * rate);
    anim.cage = ease(anim.cage, anim.cageTo, 3); anim.conc = ease(anim.conc, anim.concTo, 1.6); anim.lift = ease(anim.lift, anim.liftTo, 2);
    if (G && concrete) { G.cage.position.y = anim.cage; concrete.scale.y = Math.max(0.001, anim.conc); G.block.position.y = anim.lift; G.rig.position.y = anim.lift; }
    controls.update(); renderer.render(scene, camera); overlay();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    setBlock(b) { block = b; build(); wasLift = null; apply(); frame(); },
    setStep(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); apply(); },
    setMeasurements(on) { measure = on; },
    resetView: frame,
    state() {
      const shown = G ? (Object.keys(G) as (keyof NonNullable<typeof G>)[]).filter(k => { let o: THREE.Object3D | null = G![k]; while (o && o !== world) { if (!o.visible) return false; o = o.parent; } return true; }) : [];
      return { block: block?.id ?? "", step, shown, bars: G ? G.cage.children.filter(c => (c as THREE.Mesh).geometry instanceof THREE.TubeGeometry).length : 0, labels: labelList.length, dims: measure ? dimLayer.querySelectorAll("text").length : 0 };
    },
    dispose() {
      cancelAnimationFrame(raf); ro?.disconnect(); controls.dispose();
      world?.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      for (const m of [...Object.values(mat), ...barMats.values()]) m.dispose();
      renderer.dispose(); canvas.remove(); dimLayer.remove(); labelLayer.remove();
    }
  };
}
