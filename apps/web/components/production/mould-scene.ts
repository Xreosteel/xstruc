// The 3D view of the /production page: one footing block being cast, step by step. The steel bed, the shutters with
// their magnets and adapters, the engine's cage on chairs (lowered in), the anchor bridges and pin jig, the concrete
// rising, the poly, then the stripped block lifted on its two anchors. Labels and measurements are drawn over the
// canvas each frame from the points in lib/production/footings.ts. Framework-free; MouldViewer.tsx wraps it.
//
// Drawn as an engineering view, not a cartoon: an orthographic camera with the standard views (isometric, plan, side
// and end elevation), physically based materials (painted and bare steel, black rebar, concrete wet and cured) lit by
// a studio environment with soft shadows, thin edge lines on the steelwork, and over it leader callouts, dimensions
// with arrowheads, an axis triad and, in the flat views, a scale bar.
//
// The mould's frame, in mm: x along the block from one end, y up from the bed, z across from one side. The engine's
// cage is x along, y across, z up, so its points are placed as (x, z, y).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { adapterHeight, bedRow, bridgeLength, chairsAt, dims3, endRibs, hookHeight, labels, magnets, BED_DEFAULT, LIFT_STEP, MAGNET, OVERRUN, SHUTTER, STEPS, type Block, type Dim3, type Label, type P3 } from "@/lib/production/footings";

export type ViewName = "iso" | "plan" | "side" | "end";
export interface MouldScene {
  setBlock(b: Block): void;
  setStep(step: number): void;
  setMeasurements(on: boolean): void;
  setView(v: ViewName): void;
  resetView(): void;
  /** What is drawn now, for the browser tests. */
  state(): { block: string; step: number; view: ViewName; shown: string[]; bars: number; labels: number; dims: number };
  dispose(): void;
}

/** Drawing ink and the paper it sits on (the viewport's background runs from PAPER to PAPER_LOW). */
export const INK = "#1b2026", PAPER = "#eef1f4", PAPER_LOW = "#cdd3da";
const DIRS: Record<ViewName, [number, number, number]> = { iso: [0.78, 0.66, 1], plan: [0, 1, 0.002], side: [0, 0.001, 1], end: [1, 0.001, 0] };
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

/** A grey mottle for concrete and plate: blotches with fine grain over them, the same every time (seeded). */
function mottle(seed: number, base: number, amp: number, size = 256): THREE.CanvasTexture {
  let s = seed >>> 0;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const c = document.createElement("canvas"); c.width = c.height = size;
  const x = c.getContext("2d")!, small = document.createElement("canvas"); small.width = small.height = 16;
  const sx = small.getContext("2d")!, im = sx.createImageData(16, 16);
  for (let i = 0; i < 256; i++) { const v = Math.round(base + (rnd() - 0.5) * amp); im.data.set([v, v, v, 255], i * 4); }
  sx.putImageData(im, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(small, 0, 0, size, size);
  const fine = x.getImageData(0, 0, size, size);
  for (let i = 0; i < fine.data.length; i += 4) { const d = (rnd() - 0.5) * amp * 0.55; fine.data[i] += d; fine.data[i + 1] += d; fine.data[i + 2] += d; }
  x.putImageData(fine, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function gradient(top: string, bottom: string): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 2; c.height = 256;
  const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top); g.addColorStop(1, bottom); x.fillStyle = g; x.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMouldScene(container: HTMLElement): MouldScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  container.appendChild(canvas);
  const NS = "http://www.w3.org/2000/svg";
  const dimLayer = document.createElementNS(NS, "svg");
  Object.assign(dimLayer.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", fontFamily: "var(--font-sans)" });
  const labelLayer = document.createElement("div");
  Object.assign(labelLayer.style, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden" });
  container.append(dimLayer, labelLayer);

  const scene = new THREE.Scene();
  const bg = gradient(PAPER, PAPER_LOW); scene.background = bg;
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env; scene.environmentIntensity = 0.75;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7d848c, 0.55));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 3; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45); fill.position.set(-4000, 2500, -3000); scene.add(fill);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.ShadowMaterial({ opacity: 0.16 }));
  catcher.rotation.x = -Math.PI / 2; catcher.receiveShadow = true; scene.add(catcher);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -60000, 60000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minZoom = 0.35; controls.maxZoom = 10;
  controls.maxPolarAngle = Math.PI / 2;   // never under the bed

  const std = (color: string, metalness: number, roughness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...o });
  const concTex = mottle(7, 238, 14), plateTex = mottle(11, 232, 12);
  plateTex.repeat.set(6, 3);
  const mat = {
    bed: std("#6c737a", 0.72, 0.48, { map: plateTex }), frame: std("#454b51", 0.6, 0.55),
    shutter: std("#8d969e", 0.7, 0.4), magnet: std("#353a40", 0.45, 0.42), button: std("#a5372c", 0.15, 0.5),
    bridge: std("#b3b9be", 0.85, 0.3), former: std("#8c3a30", 0.05, 0.85), castin: std("#c6cbcf", 0.9, 0.26),
    concrete: std("#cfccc5", 0, 0.93, { map: concTex }), wet: std("#8d8a84", 0.05, 0.16, { map: concTex }),
    chair: std("#6d7378", 0, 0.7), rebar: std("#4d4741", 0.55, 0.56),
    release: std("#59606a", 0.35, 0.06, { transparent: true, opacity: 0.5, depthWrite: false }), chalk: new THREE.MeshBasicMaterial({ color: "#2f6fb8" }),
    poly: std("#1f2429", 0, 0.22, { transparent: true, opacity: 0.62, side: THREE.DoubleSide }), recess: std("#3b4045", 0.1, 0.9),
    sling: std("#2b3035", 0.85, 0.35), clutch: std("#3c4147", 0.8, 0.32)
  };
  const edgeMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.4 });
  const box = (g: THREE.Group, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material, edges = true) => {
    const geo = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)), mesh = new THREE.Mesh(geo, m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); mesh.castShadow = mesh.receiveShadow = edges;
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
    g.add(mesh); return mesh;
  };
  const cyl = (g: THREE.Group, a: P3, b: P3, r: number, m: THREE.Material, seg = 16) => {
    const A = V(a), B = V(b), dir = B.clone().sub(A), len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
    mesh.position.copy(A.add(B).multiplyScalar(0.5)); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); mesh.castShadow = true; g.add(mesh);
  };

  let block: Block | null = null, step = 0, measure = true, view: ViewName = "iso", world: THREE.Group | null = null;
  let G: Record<"bed" | "rel" | "mark" | "sides" | "ends" | "bridge" | "poly" | "rig" | "block" | "cage" | "conc" | "cast" | "formers" | "recess", THREE.Group> | null = null;
  let concrete: THREE.Mesh | null = null;
  let labelList: { el: HTMLSpanElement; at: THREE.Vector3 }[] = [], dimList: Dim3[] = [];
  const anim = { cage: 0, cageTo: 0, conc: 0, concTo: 0, lift: 0, liftTo: 0 };
  const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function build() {
    if (!block) return;
    const b = block, { L, W, H } = b, m = magnets(b), hp = adapterHeight(b), mo = SHUTTER + MAGNET.gap, far = mo + MAGNET.out;
    if (world) { scene.remove(world); world.traverse(o => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); }); }
    world = new THREE.Group(); world.position.set(-L / 2, -H / 2, -W / 2); scene.add(world);
    catcher.position.y = -H / 2 - 281;
    const grp = (parent: THREE.Object3D = world!) => { const g = new THREE.Group(); parent.add(g); return g; };
    const blk = grp();
    G = { bed: grp(), rel: grp(), mark: grp(), sides: grp(), ends: grp(), bridge: grp(), poly: grp(), rig: grp(), block: blk, cage: grp(blk), conc: grp(blk), cast: grp(blk), formers: grp(blk), recess: grp(blk) };
    // the casting bed as the block sits on it (lengthways, or turned across the 2.4 m bed), its frame under it
    const bw = BED_DEFAULT.width * 1000, along = bedRow(b, BED_DEFAULT).turn === "along";
    const [bx0, bx1, bz0, bz1] = along ? [-1500, L + 1500, W / 2 - bw / 2, W / 2 + bw / 2] : [L / 2 - bw / 2, L / 2 + bw / 2, -1500, W + 1500];
    plateTex.repeat.set((bx1 - bx0) / 1500, (bz1 - bz0) / 1500); concTex.repeat.set(Math.max(1, Math.round(L / W)), 1);
    const plate = box(G.bed, bx0, bx1, -30, 0, bz0, bz1, mat.bed); plate.castShadow = false;
    box(G.bed, bx0 + (along ? 0 : 90), bx1 - (along ? 0 : 90), -280, -30, bz0 + (along ? 90 : 0), bz1 - (along ? 90 : 0), mat.frame);
    // release on the footprint, chalk lines
    box(G.rel, 0, L, 0, 1.2, 0, W, mat.release, false);
    for (const z of [0, W]) box(G.mark, 0, L, 0.5, 2.5, z - 3, z + 3, mat.chalk, false);
    for (const x of [0, L]) box(G.mark, x - 3, x + 3, 0.5, 2.5, 0, W, mat.chalk, false);
    box(G.mark, 0, L, 0.5, 2.5, W / 2 - 2, W / 2 + 2, mat.chalk, false); box(G.mark, L / 2 - 2, L / 2 + 2, 0.5, 2.5, 0, W, mat.chalk, false);
    // side shutters: face plate, flanges, ribs at 400; a magnet, its adapter plate and brace at each position
    for (const [z0, s] of [[0, -1], [W, 1]]) {
      const z = (a: number) => z0 + s * a;
      box(G.sides, -OVERRUN, L + OVERRUN, 0, H, z(0), z(6), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, H - 6, H, z(6), z(SHUTTER), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, 0, 6, z(6), z(SHUTTER), mat.shutter);
      for (let x = -40; x <= L + 40; x += 400) box(G.sides, x - 3, x + 3, 6, H - 6, z(6), z(SHUTTER), mat.shutter);
      for (const x of m.sideAt) {
        box(G.sides, x - MAGNET.along / 2, x + MAGNET.along / 2, 0, MAGNET.high, z(mo), z(far), mat.magnet); cyl(G.sides, [x, MAGNET.high, z(150)], [x, MAGNET.high + 30, z(150)], 13, mat.button);
        box(G.sides, x - 50, x + 50, 0, hp, z(SHUTTER), z(SHUTTER + 8), mat.shutter); cyl(G.sides, [x, MAGNET.high, z(170)], [x, hp, z(72)], 8, mat.shutter, 10);
      }
    }
    // end shutters between them
    for (const [x0, s] of [[0, -1], [L, 1]]) {
      const x = (a: number) => x0 + s * a;
      box(G.ends, x(0), x(6), 0, H, 0, W, mat.shutter); box(G.ends, x(6), x(SHUTTER), H - 6, H, 0, W, mat.shutter);
      for (const z of endRibs(b)) box(G.ends, x(6), x(SHUTTER), 0, H - 6, z - 3, z + 3, mat.shutter);
      for (const z of m.endAt) { box(G.ends, x(mo), x(far + 10), 0, MAGNET.high, z - 70, z + 70, mat.magnet); cyl(G.ends, [x(150), MAGNET.high, z], [x(150), MAGNET.high + 30, z], 13, mat.button); }
    }
    // the cage, from the engine: every bar along its drawn centreline, in black bar steel
    for (const bar of b.bars) {
      const curve = new Polyline(bar.path.map(p => new THREE.Vector3(p[0], p[2], p[1])));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(curve.len / 14)), bar.r, 10, false), mat.rebar);
      tube.castShadow = true; G.cage.add(tube);
    }
    // chairs under the ligs and wheel spacers on their legs travel with the cage
    for (const x of chairsAt(b)) for (const z of endRibs(b)) { const c = new THREE.Mesh(new THREE.ConeGeometry(22, 50, 4), mat.chair); c.position.set(x, 25, z); c.castShadow = true; G.cage.add(c); }
    const n = b.ligX.length, at = H > 400 ? [b.ligX[1], b.ligX[n - 2]] : [b.ligX[2], b.ligX[Math.floor(n / 2)], b.ligX[n - 3]], leg = b.cover + 6;
    for (const x of at) for (const z of [leg, W - leg]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 8, 24), mat.chair); w.rotation.z = Math.PI / 2; w.position.set(x + 10, H / 2, z); G.cage.add(w); }
    for (const x of [leg, L - leg]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 8, 24), mat.chair); w.rotation.x = Math.PI / 2; w.position.set(x, H / 2, (b.across[1] ?? W * 0.29) + 14); G.cage.add(w); }
    // cast-ins from the engine (anchors, pins); a recess former and a bridge at each anchor; the pin jig
    for (const p of b.parts) cyl(G.cast, [p.a[0], p.a[2], p.a[1]], [p.b[0], p.b[2], p.b[1]], p.r, mat.castin, 20);
    const lap = (bridgeLength(b) - W) / 2;
    for (const x of b.anchors) {
      const former = new THREE.Mesh(new THREE.SphereGeometry(45, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat.former); former.position.set(x, H, W / 2); G.formers.add(former);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(45, 32), mat.recess); hole.rotation.x = -Math.PI / 2; hole.position.set(x, H + 1, W / 2); G.recess.add(hole);
      box(G.bridge, x - 38, x + 38, H, H + 50, -lap, W + lap, mat.bridge); cyl(G.bridge, [x, H, W / 2], [x, H + 40, W / 2], 6, mat.castin);
      for (const z of [-110, W + 110]) box(G.bridge, x - 45, x + 45, H - 60, H + 60, z - 12, z + 12, mat.bridge);
    }
    for (const p of b.pins) { box(G.bridge, p[0] - 25, p[0] + 25, H + 40, H + 52, -120, W + 120, mat.bridge); for (const z of [-90, W + 90]) box(G.bridge, p[0] - 25, p[0] + 25, H, H + 40, z - 10, z + 10, mat.bridge); }
    // concrete, scaled up from the bed as it is poured; the poly over it
    const cg = new THREE.BoxGeometry(L, H, W); cg.translate(L / 2, H / 2, W / 2);
    concrete = new THREE.Mesh(cg, mat.wet); concrete.castShadow = concrete.receiveShadow = true;
    concrete.add(new THREE.LineSegments(new THREE.EdgesGeometry(cg), edgeMat)); G.conc.add(concrete);
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(L + 500, W + 500, 8, 4), mat.poly); sheet.rotation.x = -Math.PI / 2; sheet.position.set(L / 2, H + 60, W / 2); G.poly.add(sheet);
    // the lifting rig: a clutch on each anchor, two legs to the hook
    const hook: P3 = [L / 2, H + hookHeight(b), W / 2];
    for (const x of b.anchors) { const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 9, 12, 28), mat.clutch); ring.position.set(x, H + 30, W / 2); ring.castShadow = true; G.rig.add(ring); cyl(G.rig, [x, H + 55, W / 2], hook, 7, mat.sling, 10); }
    const eye = new THREE.Mesh(new THREE.TorusGeometry(40, 12, 12, 28, Math.PI * 1.4), mat.clutch); eye.position.set(hook[0], hook[1] + 40, hook[2]); eye.rotation.z = Math.PI * 0.8; G.rig.add(eye);
    // the sun's shadow covers the mould and the lift
    const r = Math.max(L, W) / 2 + 1800, cam = sun.shadow.camera;
    sun.position.set(2600, 6000, 3600); sun.target.position.set(0, 0, 0);
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 100, far: 20000 }); cam.updateProjectionMatrix();
    anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo;
  }

  /** How tall the scene is at a step: the mould, the cage held above it, or the block on its slings. */
  const reach = (b: Block, i: number) => i === LIFT_STEP ? b.H + 400 + hookHeight(b) + 150 : STEPS[i].show.lift === "hover" ? 2 * b.H + 720 : b.H + 160;
  let framedFor = "";
  function apply() {
    if (!block || !G) return;
    const s = STEPS[step].show, b = block;
    const key = b.id + ":" + reach(b, step);
    if (framedFor !== key) { framedFor = key; frame(); }
    G.rel.visible = !!s.rel && !s.strip; G.mark.visible = !!s.mark && !s.strip; G.sides.visible = !!s.sides && !s.strip; G.ends.visible = !!s.ends && !s.strip;
    G.cage.visible = !!s.cage; G.cast.visible = !!s.bridge || !!s.strip; G.formers.visible = !!s.bridge && !s.strip; G.bridge.visible = !!s.bridge && !s.strip;
    G.recess.visible = !!s.strip; G.poly.visible = !!s.poly; G.rig.visible = !!s.rig; G.conc.visible = !!s.conc;
    if (concrete) concrete.material = s.strip ? mat.concrete : mat.wet;   // wet and glossy until stripped
    anim.cageTo = s.lift === "hover" ? b.H + 650 : 0; anim.concTo = s.conc ? 1 : 0; anim.liftTo = s.lift === "up" ? 400 : 0;
    if (s.conc === "pour" && anim.conc > 0.95) anim.conc = 0;
    if (still()) { anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo; }
    const off = new THREE.Vector3(-b.L / 2, -b.H / 2, -b.W / 2);
    labelLayer.replaceChildren();
    labelList = labels(b, step).map((l: Label) => {
      const el = document.createElement("span");
      el.textContent = l.text; el.className = "xs-mould-label";
      Object.assign(el.style, { position: "absolute", left: "0", top: "0", font: `600 ${container.clientWidth < 560 ? 10 : 11.5}px/1.25 var(--font-sans)`, letterSpacing: "0.05em", textTransform: "uppercase", background: "#ffffff", color: INK, border: "1px solid " + INK, padding: "3px 7px", whiteSpace: "nowrap", boxShadow: "0 1px 2px rgba(20,25,30,.15)" });
      labelLayer.appendChild(el);
      return { el, at: V(l.at).add(off) };
    });
    dimList = dims3(b, step);
  }

  // ---- the camera: orthographic, fitted to what the step shows, from the view's direction (or the user's own)
  let half = 1500;
  const fitFrustum = () => {
    const a = (container.clientWidth || 800) / (container.clientHeight || 500);
    Object.assign(camera, { left: -half * a, right: half * a, top: half, bottom: -half }); camera.updateProjectionMatrix();
  };
  function frame(dirIn?: THREE.Vector3) {
    if (!block) return;
    const { L, W, H } = block, top = reach(block, step);
    const d = (dirIn ?? camera.position.clone().sub(controls.target)).normalize();
    if (!isFinite(d.x) || d.lengthSq() < 0.5) d.set(...DIRS.iso).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize(), up = new THREE.Vector3().crossVectors(d, right);
    let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity;
    for (const x of [-300, L + 300]) for (const y of [-30, top]) for (const z of [-300, W + 300]) {
      const p = new THREE.Vector3(x - L / 2, y - H / 2, z - W / 2), r = p.dot(right), u = p.dot(up);
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    }
    const a = (container.clientWidth || 800) / (container.clientHeight || 500);
    half = Math.max((u1 - u0) / 2, (r1 - r0) / 2 / a) * 1.2;
    const target = right.clone().multiplyScalar((r0 + r1) / 2).add(up.clone().multiplyScalar((u0 + u1) / 2));
    controls.target.copy(target); camera.position.copy(target).add(d.multiplyScalar(20000)); camera.zoom = 1;
    fitFrustum(); controls.update();
  }
  // a new size (a phone turned, a window resized) frames the scene again from the same direction
  const resize = () => { renderer.setSize(container.clientWidth || 800, container.clientHeight || 500, false); if (block) frame(); else fitFrustum(); };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(container); resize();

  // ---- the drawing over the canvas
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const arrow = (p: [number, number], ux: number, uy: number) => {   // a filled arrowhead with its point at p, pointing along (ux, uy)
    const l = 9, w = 2.6, bx = p[0] - ux * l, by = p[1] - uy * l;
    return `<path d="M${r1(p[0])} ${r1(p[1])}L${r1(bx - uy * w)} ${r1(by + ux * w)}L${r1(bx + uy * w)} ${r1(by - ux * w)}Z" fill="${INK}"/>`;
  };
  function overlay() {
    if (!block) return;
    const b = block, w = container.clientWidth, h = container.clientHeight, off = new THREE.Vector3(-b.L / 2, -b.H / 2, -b.W / 2);
    const P = (p: P3, lifted?: boolean): [number, number] | null => { const v = V(p).add(off); if (lifted) v.y += anim.lift; v.project(camera); return v.z < 1 && v.z > -1 ? [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] : null; };
    let g = "";
    if (measure) for (const d of dimList) {
      const o = d.off, A = P(d.a, d.lifted), B = P(d.b, d.lifted), A2 = P([d.a[0] + o[0], d.a[1] + o[1], d.a[2] + o[2]], d.lifted), B2 = P([d.b[0] + o[0], d.b[1] + o[1], d.b[2] + o[2]], d.lifted);
      if (!A || !B || !A2 || !B2) continue;
      const dx = B2[0] - A2[0], dy = B2[1] - A2[1], len = Math.hypot(dx, dy);
      if (len < 6) continue;
      const ux = dx / len, uy = dy / len;
      // extension lines: a small gap off the object, a little past the dimension line
      for (const [p, q] of [[A, A2], [B, B2]] as [number, number][][]) {
        const ex = q[0] - p[0], ey = q[1] - p[1], el = Math.hypot(ex, ey);
        if (el > 4) g += `<line x1="${r1(p[0] + (ex / el) * 3)}" y1="${r1(p[1] + (ey / el) * 3)}" x2="${r1(q[0] + (ex / el) * 5)}" y2="${r1(q[1] + (ey / el) * 5)}" stroke="${INK}" stroke-opacity=".65" stroke-width=".8"/>`;
      }
      const inside = len > 30;   // short dimensions: arrows outside, pointing in
      g += `<line x1="${r1(A2[0] - (inside ? 0 : ux * 14))}" y1="${r1(A2[1] - (inside ? 0 : uy * 14))}" x2="${r1(B2[0] + (inside ? 0 : ux * 14))}" y2="${r1(B2[1] + (inside ? 0 : uy * 14))}" stroke="${INK}" stroke-width=".9"/>`;
      g += inside ? arrow(A2, -ux, -uy) + arrow(B2, ux, uy) : arrow(A2, ux, uy) + arrow(B2, -ux, -uy);
      let ang = (Math.atan2(dy, dx) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
      const rad = (ang * Math.PI) / 180, gx = r1((A2[0] + B2[0]) / 2 + Math.sin(rad) * 9), gy = r1((A2[1] + B2[1]) / 2 - Math.cos(rad) * 9);
      g += `<text x="${gx}" y="${gy}" transform="rotate(${r1(ang)} ${gx} ${gy})" font-size="12.5" font-weight="600" text-anchor="middle" dominant-baseline="middle" fill="${INK}" style="stroke:${PAPER};stroke-width:3.5px;paint-order:stroke;font-variant-numeric:tabular-nums">${d.text.toUpperCase()}</text>`;
    }
    // leader callouts: a dot on the part, a leader out and away from the block, a shoulder, the label
    const mid = P([b.L / 2, b.H / 2, b.W / 2]) ?? [w / 2, h / 2];
    const placed: [number, number, number, number][] = [];
    for (const l of labelList) {
      const v = l.at.clone().project(camera), ax = ((v.x + 1) / 2) * w, ay = ((1 - v.y) / 2) * h;
      const ok = v.z < 1 && ax > 0 && ax < w && ay > 0 && ay < h;
      l.el.style.display = ok ? "block" : "none";
      if (!ok) continue;
      const sx = ax >= mid[0] ? 1 : -1, sy = ay > mid[1] + 8 ? 1 : -1, ew = l.el.offsetWidth, eh = l.el.offsetHeight;
      let ex = ax + sx * 38, ey = ay + sy * 30;
      let left = sx > 0 ? ex + 18 : ex - 18 - ew, top = ey - eh / 2;
      left = Math.max(6, Math.min(w - ew - 6, left)); top = Math.max(6, Math.min(h - eh - 6, top));
      for (let i = 0; i < 8; i++) {
        const hit = placed.find(q => left < q[0] + q[2] + 6 && left + ew + 6 > q[0] && top < q[1] + q[3] + 4 && top + eh + 4 > q[1]);
        if (!hit) break;
        top = sy > 0 ? hit[1] + hit[3] + 4 : hit[1] - eh - 4; top = Math.max(6, Math.min(h - eh - 6, top));
      }
      placed.push([left, top, ew, eh]);
      ey = top + eh / 2; const sxEdge = left + ew / 2 > ax ? left : left + ew; ex = sxEdge - (left + ew / 2 > ax ? 18 : -18);
      l.el.style.transform = `translate(${r1(left)}px, ${r1(top)}px)`;
      g += `<polyline points="${r1(ax)},${r1(ay)} ${r1(ex)},${r1(ey)} ${r1(sxEdge)},${r1(ey)}" fill="none" stroke="${INK}" stroke-width=".9"/><circle cx="${r1(ax)}" cy="${r1(ay)}" r="2.6" fill="${INK}"/>`;
    }
    // axis triad: x along the block, y across, z up (the engine's axes)
    const q = camera.quaternion.clone().invert(), ox = 38, oy = h - 38;
    for (const [vec, name, col] of [[[1, 0, 0], "X", "#b23b3b"], [[0, 0, 1], "Y", "#2f7a45"], [[0, 1, 0], "Z", "#2f5fae"]] as [P3, string, string][]) {
      const s = V(vec).applyQuaternion(q), tx = ox + s.x * 24, ty = oy - s.y * 24;
      if (Math.hypot(s.x, s.y) < 0.25) { g += `<circle cx="${ox}" cy="${oy}" r="4" fill="none" stroke="${col}" stroke-width="1.6"/><circle cx="${ox}" cy="${oy}" r="1.2" fill="${col}"/><text x="${ox + 9}" y="${oy + 10}" font-size="11" font-weight="700" fill="${col}">${name}</text>`; continue; }
      g += `<line x1="${ox}" y1="${oy}" x2="${r1(tx)}" y2="${r1(ty)}" stroke="${col}" stroke-width="2"/><text x="${r1(ox + s.x * 34)}" y="${r1(oy - s.y * 34)}" font-size="11" font-weight="700" fill="${col}" text-anchor="middle" dominant-baseline="middle">${name}</text>`;
    }
    // a scale bar in the flat views, where one length reads the same everywhere
    if (view !== "iso") {
      const pxPerMm = (h * camera.zoom) / (camera.top - camera.bottom), want = 140 / pxPerMm;
      const nice = [100, 200, 250, 500, 1000, 2000, 2500, 5000].reduce((a, c) => (Math.abs(c - want) < Math.abs(a - want) ? c : a)), px = nice * pxPerMm, x0 = w - 24 - px, y0 = h - 30;
      g += `<rect x="${r1(x0)}" y="${y0}" width="${r1(px / 2)}" height="5" fill="${INK}"/><rect x="${r1(x0 + px / 2)}" y="${y0}" width="${r1(px / 2)}" height="5" fill="#fff" stroke="${INK}" stroke-width=".8"/>`;
      g += [0, nice / 2, nice].map((t, i) => `<text x="${r1(x0 + (px * i) / 2)}" y="${y0 - 6}" font-size="10.5" fill="${INK}" text-anchor="middle">${t}</text>`).join("") + `<text x="${r1(x0 + px + 4)}" y="${y0 + 5}" font-size="10.5" fill="${INK}">mm</text>`;
    }
    dimLayer.innerHTML = g;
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
    setBlock(b) { block = b; build(); framedFor = ""; apply(); frame(new THREE.Vector3(...DIRS[view])); },
    setStep(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); apply(); },
    setMeasurements(on) { measure = on; },
    setView(v) { view = v; frame(new THREE.Vector3(...DIRS[v])); },
    resetView() { frame(new THREE.Vector3(...DIRS[view])); },
    state() {
      const shown = G ? (Object.keys(G) as (keyof NonNullable<typeof G>)[]).filter(k => { let o: THREE.Object3D | null = G![k]; while (o && o !== world) { if (!o.visible) return false; o = o.parent; } return true; }) : [];
      return { block: block?.id ?? "", step, view, shown, bars: G ? G.cage.children.filter(c => (c as THREE.Mesh).geometry instanceof THREE.TubeGeometry).length : 0, labels: labelList.length, dims: measure ? dimLayer.querySelectorAll("text[transform]").length : 0 };
    },
    dispose() {
      cancelAnimationFrame(raf); ro?.disconnect(); controls.dispose();
      world?.traverse(o => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); });
      for (const m of Object.values(mat)) m.dispose();
      edgeMat.dispose(); concTex.dispose(); plateTex.dispose(); bg.dispose(); env.dispose(); pmrem.dispose(); catcher.geometry.dispose();
      renderer.dispose(); canvas.remove(); dimLayer.remove(); labelLayer.remove();
    }
  };
}
