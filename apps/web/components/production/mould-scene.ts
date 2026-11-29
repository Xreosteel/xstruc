// The 3D view of the /production page: one footing block being cast, step by step. The steel bed, the shutters with
// their magnets and adapters, the engine's cage on chairs (lowered in), the anchor bridges and pin jig, the concrete
// rising, the poly, then the stripped block lifted on its two anchors. Labels and measurements are drawn over the
// canvas each frame from the points in lib/production/footings.ts. Framework-free; MouldViewer.tsx wraps it.
//
// Rendered as a studio shot: image-based light from a room environment (so steel reflects something), one key light
// with soft shadows, filmic tone mapping, and materials with their own surface (brushed plate, cast concrete) drawn into small canvas textures here, so the page loads no image files.
//
// The mould's frame, in mm: x along the block from one end, y up from the bed, z across from one side. The engine's
// cage is x along, y across, z up, so its points are placed as (x, z, y).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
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

const BED_THICK = 90, BED_EDGE = 480;   // the bed plate: its thickness, and how far it runs past the block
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

// ---- surfaces, drawn once into canvases (a fixed sequence in place of Math.random, so every load looks the same)
function texture(size: number, draw: (g: CanvasRenderingContext2D, s: number, rnd: () => number) => void, colour = false): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = size;
  let seed = 20261130; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  draw(c.getContext("2d")!, size, rnd);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Cast concrete: an even grey with fine speckle, a few soft blotches and pin holes. Used for colour and for relief. */
const concreteTexture = () => texture(512, (g, s, rnd) => {
  g.fillStyle = "#c9c7c1"; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 26; i++) { const x = rnd() * s, y = rnd() * s, r = 40 + rnd() * 110, grad = g.createRadialGradient(x, y, 0, x, y, r), dark = rnd() > 0.5; grad.addColorStop(0, dark ? "rgba(70,70,68,0.10)" : "rgba(255,255,250,0.10)"); grad.addColorStop(1, "rgba(128,128,128,0)"); g.fillStyle = grad; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const img = g.getImageData(0, 0, s, s), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(60,60,58,${0.25 + rnd() * 0.35})`; g.beginPath(); g.arc(rnd() * s, rnd() * s, 0.5 + rnd() * 1.6, 0, Math.PI * 2); g.fill(); }
}, true);
/** Rolled plate: long faint streaks along the grain, for how rough each part of the surface is. */
const plateTexture = () => texture(256, (g, s, rnd) => {
  g.fillStyle = "#b4b4b4"; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) { const v = 120 + Math.floor(rnd() * 120); g.strokeStyle = `rgba(${v},${v},${v},0.35)`; g.lineWidth = 0.5 + rnd(); const y = rnd() * s, x = rnd() * s, w = 30 + rnd() * 200; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + (rnd() - 0.5) * 2); g.stroke(); }
});

export function createMouldScene(container: HTMLElement): MouldScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);                      // the backdrop is the container's own, a soft studio gradient
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
  const backdrop = container.style.background;
  container.style.background = "radial-gradient(120% 90% at 50% 38%, #2b3440 0%, #171c23 55%, #0d1014 100%)";
  container.appendChild(canvas);
  const NS = "http://www.w3.org/2000/svg";
  const dimLayer = document.createElementNS(NS, "svg");
  Object.assign(dimLayer.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", color: "#f4f6f9" });
  const labelLayer = document.createElement("div");
  Object.assign(labelLayer.style, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden" });
  container.append(dimLayer, labelLayer);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture; scene.environmentIntensity = 0.2;
  scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x2a3038, 0.3));
  const key = new THREE.DirectionalLight(0xfff1df, 4.4);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 12; key.shadow.radius = 5;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xcfe0ff, 1.1); rim.position.set(3200, 2000, -2800); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 20, 80000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.maxPolarAngle = Math.PI * 0.495;

  const plate = plateTexture(), cast = concreteTexture();
  const M = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.6, ...o });
  const mat = {
    bed: M("#59636f", { metalness: 0.4, roughness: 0.62, roughnessMap: plate }), shutter: M("#a3adba", { metalness: 0.45, roughness: 0.5, roughnessMap: plate }),
    magnet: M("#d9660f", { metalness: 0.1, roughness: 0.5 }), button: M("#16191e", { metalness: 0.4, roughness: 0.35 }),
    bridge: M("#d6aa1c", { metalness: 0.55, roughness: 0.42 }), former: M("#c63f2b", { roughness: 0.82, metalness: 0 }), castin: M("#c6ced7", { metalness: 0.95, roughness: 0.28 }),
    concrete: M("#b9b8b3", { roughness: 0.94, metalness: 0, map: cast, bumpMap: cast, bumpScale: 1.2, transparent: true, opacity: 0.55 }), chair: M("#f4f4f2", { roughness: 0.55, metalness: 0 }),
    release: M("#f0b44c", { transparent: true, opacity: 0.22, roughness: 0.12, metalness: 0, depthWrite: false }), chalk: new THREE.MeshBasicMaterial({ color: "#f3f3ee" }),
    poly: new THREE.MeshPhysicalMaterial({ color: "#dfe8f0", transparent: true, opacity: 0.34, roughness: 0.14, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    recess: M("#55585c", { roughness: 1, metalness: 0 }), sling: M("#f0c22a", { roughness: 0.85, metalness: 0 }), clutch: M("#2c3038", { metalness: 0.85, roughness: 0.35 }),
    floor: new THREE.ShadowMaterial({ color: "#000000", opacity: 0.45 })
  };
  const barMats = new Map<string, THREE.MeshStandardMaterial>();
  const box = (g: THREE.Group, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material, round = 0) => {
    const sx = Math.abs(x1 - x0), sy = Math.abs(y1 - y0), sz = Math.abs(z1 - z0);
    const geo = round ? new RoundedBoxGeometry(sx, sy, sz, 3, Math.min(round, sx / 2, sy / 2, sz / 2)) : new THREE.BoxGeometry(sx, sy, sz);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(mesh);
    return mesh;
  };
  const cyl = (g: THREE.Group, a: P3, b: P3, r: number, m: THREE.Material, seg = 16) => {
    const A = V(a), B = V(b), dir = B.clone().sub(A), len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
    mesh.position.copy(A.add(B).multiplyScalar(0.5)); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); g.add(mesh);
  };
  /** Stretch a box's texture to real size, so plate and concrete look the same scale on every face. */
  const scaleUv = (mesh: THREE.Mesh, per: number, w: number, h: number) => { const uv = mesh.geometry.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / per, (uv.getY(i) * h) / per); uv.needsUpdate = true; };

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
    // the floor (unseen but for the shadow on it), the bed as a thick steel plate, the release on the footprint, the chalk lines
    const R = Math.hypot(L + 2 * BED_EDGE, W + 2 * BED_EDGE) / 2 + 300;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R * 3.2, 64), mat.floor); floor.rotation.x = -Math.PI / 2; floor.position.set(L / 2, -BED_THICK - 1, W / 2); floor.receiveShadow = true; G.bed.add(floor);
    scaleUv(box(G.bed, -BED_EDGE, L + BED_EDGE, -BED_THICK, 0, -BED_EDGE, W + BED_EDGE, mat.bed, 10), 900, L + 2 * BED_EDGE, W + 2 * BED_EDGE);
    box(G.rel, 0, L, 0.5, 2, 0, W, mat.release);
    for (const z of [0, W]) box(G.mark, 0, L, 1, 3, z - 3, z + 3, mat.chalk);
    for (const x of [0, L]) box(G.mark, x - 3, x + 3, 1, 3, 0, W, mat.chalk);
    box(G.mark, 0, L, 1, 3, W / 2 - 1.5, W / 2 + 1.5, mat.chalk); box(G.mark, L / 2 - 1.5, L / 2 + 1.5, 1, 3, 0, W, mat.chalk);
    // side shutters: face plate, flanges, ribs at 400; a magnet, its adapter plate and brace at each position
    const magnet = (g: THREE.Group, x0: number, x1: number, z0: number, z1: number, bx: number, bz: number) => {
      box(g, x0, x1, 0, MAGNET.high, z0, z1, mat.magnet, 9);
      cyl(g, [bx, MAGNET.high, bz], [bx, MAGNET.high + 34, bz], 15, mat.button, 24); cyl(g, [bx, MAGNET.high + 34, bz], [bx, MAGNET.high + 40, bz], 20, mat.button, 24);
    };
    for (const [z0, s] of [[0, -1], [W, 1]]) {
      const z = (a: number) => z0 + s * a;
      box(G.sides, -OVERRUN, L + OVERRUN, 0, H, z(0), z(6), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, H - 6, H, z(6), z(SHUTTER), mat.shutter); box(G.sides, -OVERRUN, L + OVERRUN, 0, 6, z(6), z(SHUTTER), mat.shutter);
      for (let x = -40; x <= L + 40; x += 400) box(G.sides, x - 3, x + 3, 6, H - 6, z(6), z(SHUTTER), mat.shutter);
      for (const x of m.sideAt) {
        magnet(G.sides, x - MAGNET.along / 2, x + MAGNET.along / 2, z(mo), z(far), x, z(150));
        box(G.sides, x - 50, x + 50, 0, hp, z(SHUTTER), z(SHUTTER + 8), mat.shutter); cyl(G.sides, [x, MAGNET.high, z(170)], [x, hp, z(72)], 8, mat.castin);
      }
    }
    // end shutters between them
    for (const [x0, s] of [[0, -1], [L, 1]]) {
      const x = (a: number) => x0 + s * a;
      box(G.ends, x(0), x(6), 0, H, 0, W, mat.shutter); box(G.ends, x(6), x(SHUTTER), H - 6, H, 0, W, mat.shutter);
      for (const z of endRibs(b)) box(G.ends, x(6), x(SHUTTER), 0, H - 6, z - 3, z + 3, mat.shutter);
      for (const z of m.endAt) magnet(G.ends, x(mo), x(far + 10), z - 70, z + 70, x(150), z);
    }
    // the cage, from the engine: every bar along its drawn centreline, in its layer's colour
    for (const bar of b.bars) {
      let material = barMats.get(bar.layer);
      if (!material) { material = M(b.colors[bar.layer] ?? "#9aa7b4", { metalness: 0.55, roughness: 0.42 }); barMats.set(bar.layer, material); }
      const curve = new Polyline(bar.path.map(p => new THREE.Vector3(p[0], p[2], p[1])));
      G.cage.add(new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, Math.round(curve.len / 12)), bar.r, 12, false), material));
    }
    // chairs under the ligs and wheel spacers on their legs travel with the cage
    for (const x of chairsAt(b)) for (const z of endRibs(b)) { const c = new THREE.Mesh(new THREE.ConeGeometry(24, 50, 6), mat.chair); c.position.set(x, 25, z); G.cage.add(c); }
    const n = b.ligX.length, at = H > 400 ? [b.ligX[1], b.ligX[n - 2]] : [b.ligX[2], b.ligX[Math.floor(n / 2)], b.ligX[n - 3]], leg = b.cover + 6;
    const wheel = () => new THREE.Mesh(new THREE.TorusGeometry(46, 9, 10, 28), mat.chair);
    for (const x of at) for (const z of [leg, W - leg]) { const w = wheel(); w.rotation.y = Math.PI / 2; w.position.set(x + 10, H / 2, z); G.cage.add(w); }
    for (const x of [leg, L - leg]) { const w = wheel(); w.position.set(x, H / 2, (b.across[1] ?? W * 0.29) + 14); G.cage.add(w); }
    // cast-ins from the engine (anchors, pins); a recess former and a bridge at each anchor; the pin jig
    for (const p of b.parts) cyl(G.cast, [p.a[0], p.a[2], p.a[1]], [p.b[0], p.b[2], p.b[1]], p.r, mat.castin, 20);
    const lap = (bridgeLength(b) - W) / 2;
    for (const x of b.anchors) {
      const former = new THREE.Mesh(new THREE.SphereGeometry(45, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat.former); former.position.set(x, H, W / 2); G.formers.add(former);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(45, 32), mat.recess); hole.rotation.x = -Math.PI / 2; hole.position.set(x, H + 1.2, W / 2); G.recess.add(hole);
      box(G.bridge, x - 38, x + 38, H, H + 50, -lap, W + lap, mat.bridge, 5); cyl(G.bridge, [x, H, W / 2], [x, H + 40, W / 2], 6, mat.castin);
      for (const z of [-110, W + 110]) box(G.bridge, x - 45, x + 45, H - 60, H + 60, z - 12, z + 12, mat.bridge, 3);
    }
    for (const p of b.pins) { box(G.bridge, p[0] - 25, p[0] + 25, H + 40, H + 52, -120, W + 120, mat.bridge, 2); for (const z of [-90, W + 90]) box(G.bridge, p[0] - 25, p[0] + 25, H, H + 40, z - 10, z + 10, mat.bridge); }
    // concrete, scaled up from the bed as it is poured; the poly lying over it in soft waves
    const cg = new RoundedBoxGeometry(L, H, W, 3, 7); cg.translate(L / 2, H / 2, W / 2);
    concrete = new THREE.Mesh(cg, mat.concrete); scaleUv(concrete, 1100, L, W); G.conc.add(concrete);
    const pg = new THREE.PlaneGeometry(L + 500, W + 500, 48, 24), pos = pg.getAttribute("position");
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), edge = Math.max(Math.abs(x) / ((L + 500) / 2), Math.abs(y) / ((W + 500) / 2)); pos.setZ(i, Math.sin(x / 130) * 5 + Math.sin(y / 90 + x / 400) * 6 - Math.max(0, edge - 0.8) * 220); }
    pg.computeVertexNormals();
    const sheet = new THREE.Mesh(pg, mat.poly); sheet.rotation.x = -Math.PI / 2; sheet.position.set(L / 2, H + 64, W / 2); G.poly.add(sheet);
    // the lifting rig: a clutch on each anchor, two sling legs to the hook
    const hook: P3 = [L / 2, H + hookHeight(b), W / 2];
    for (const x of b.anchors) { const ring = new THREE.Mesh(new THREE.TorusGeometry(32, 9, 12, 32), mat.clutch); ring.position.set(x, H + 30, W / 2); G.rig.add(ring); cyl(G.rig, [x, H + 55, W / 2], hook, 8, mat.sling); }
    const eye = new THREE.Mesh(new THREE.TorusGeometry(40, 12, 12, 32, Math.PI * 1.4), mat.clutch); eye.position.set(hook[0], hook[1] + 40, hook[2]); eye.rotation.z = Math.PI * 0.8; G.rig.add(eye);
    // everything solid casts and takes shadow; films and markings only take it
    const flat = new Set<THREE.Material>([mat.release, mat.chalk, mat.poly, mat.floor, mat.recess]);
    world.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = !flat.has(o.material as THREE.Material); o.receiveShadow = true; } });
    // the key light and its shadow, sized to the bed
    key.position.set(-R * 1.15, R * 1.35, R * 0.75); key.target.position.set(0, 0, 0);   // from the upper left, so shadows fall where the camera sees them
    const sc = key.shadow.camera; sc.left = -R * 1.25; sc.right = R * 1.25; sc.top = R * 1.25; sc.bottom = -R * 1.25; sc.near = R * 0.2; sc.far = R * 6; sc.updateProjectionMatrix();
    anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo;
  }

  let wasLift: boolean | null = null;
  function apply() {
    if (!block || !G) return;
    const s = STEPS[step].show, b = block, lifting = step === LIFT_STEP;
    if (wasLift !== null && wasLift !== lifting) frame();
    wasLift = lifting;
    G.rel.visible = !!s.rel && !s.strip; G.mark.visible = !!s.mark && !s.strip; G.sides.visible = !!s.sides && !s.strip; G.ends.visible = !!s.ends && !s.strip;
    G.cage.visible = !!s.cage; G.cast.visible = !!s.bridge || !!s.strip; G.formers.visible = !!s.bridge && !s.strip; G.bridge.visible = !!s.bridge && !s.strip;
    G.recess.visible = !!s.strip; G.poly.visible = !!s.poly; G.rig.visible = !!s.rig; G.conc.visible = !!s.conc;
    // wet concrete is darker, glossy and see-through to the cage; set and cured it is pale and matt
    const wet = s.conc === "pour", cured = !!s.strip;
    mat.concrete.color.set(wet ? "#8f918e" : cured ? "#c4c2bc" : "#a9a9a5"); mat.concrete.roughness = wet ? 0.3 : cured ? 0.94 : 0.7;
    mat.concrete.opacity = wet ? 0.55 : 1; mat.concrete.transparent = wet; mat.concrete.depthWrite = !wet; mat.concrete.needsUpdate = true;
    if (concrete) concrete.castShadow = !wet;
    anim.cageTo = s.lift === "hover" ? b.H + 650 : 0; anim.concTo = s.conc ? 1 : 0; anim.liftTo = s.lift === "up" ? 400 : 0;
    if (wet && anim.conc > 0.95) anim.conc = 0;
    if (still()) { anim.cage = anim.cageTo; anim.conc = anim.concTo; anim.lift = anim.liftTo; }
    const off = new THREE.Vector3(-b.L / 2, -b.H / 2, -b.W / 2);
    labelLayer.replaceChildren();
    labelList = labels(b, step).map((l: Label) => {
      const el = document.createElement("span"), dot = document.createElement("i");
      el.textContent = l.text; el.className = "xs-mould-label";
      Object.assign(el.style, { position: "absolute", transform: "translate(14px, -50%)", font: "600 12.5px/1.2 system-ui, sans-serif", letterSpacing: "0.01em", background: "rgba(13,16,20,0.86)", backdropFilter: "blur(4px)", color: "#eef1f5", border: "1px solid rgba(255,255,255,0.14)", borderRadius: "6px", padding: "5px 9px", whiteSpace: "nowrap", boxShadow: "0 2px 10px rgba(0,0,0,0.35)" });
      Object.assign(dot.style, { position: "absolute", left: "-19px", top: "50%", width: "9px", height: "9px", marginTop: "-4.5px", borderRadius: "50%", background: "#e5534b", boxShadow: "0 0 0 2px rgba(13,16,20,0.8)" });
      el.appendChild(dot); labelLayer.appendChild(el);
      return { el, at: V(l.at).add(off) };
    });
    dimList = dims3(b, step);
  }

  // the camera moves to a new framing over half a second; a drag takes over at once
  let tween: { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; k: number } | null = null;
  controls.addEventListener("start", () => { tween = null; });
  function frame(snap = false) {
    if (!block) return;
    const { L, W, H } = block, up = step === LIFT_STEP ? hookHeight(block) + 500 : 0, R = 0.5 * Math.hypot(L + 2 * BED_EDGE + 150, W + 2 * BED_EDGE + 150, H + 700 + up);
    const half = (camera.fov * Math.PI) / 360, dist = Math.max((R / Math.sin(half)) * 0.8, (R / Math.sin(Math.atan(Math.tan(half) * camera.aspect))) * 0.95);
    const t1 = new THREE.Vector3(0, H * 0.2 + up * 0.36, 0), p1 = new THREE.Vector3(0.75, 0.58, 0.95).normalize().multiplyScalar(dist).add(t1);
    if (snap || still()) { tween = null; camera.position.copy(p1); controls.target.copy(t1); controls.update(); }
    else tween = { p0: camera.position.clone(), p1, t0: controls.target.clone(), t1, k: 0 };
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
      const tick = (p: [number, number]) => `<line x1="${r(p[0] - (ux - uy) * 4.5)}" y1="${r(p[1] - (uy + ux) * 4.5)}" x2="${r(p[0] + (ux - uy) * 4.5)}" y2="${r(p[1] + (uy + ux) * 4.5)}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`;
      if (o[0] || o[1] || o[2]) g += `<line x1="${r(A[0])}" y1="${r(A[1])}" x2="${r(A2[0])}" y2="${r(A2[1])}" stroke="currentColor" stroke-opacity=".4" stroke-width=".8"/><line x1="${r(B[0])}" y1="${r(B[1])}" x2="${r(B2[0])}" y2="${r(B2[1])}" stroke="currentColor" stroke-opacity=".4" stroke-width=".8"/>`;
      g += `<line x1="${r(A2[0])}" y1="${r(A2[1])}" x2="${r(B2[0])}" y2="${r(B2[1])}" stroke="currentColor" stroke-width="1.1"/>` + tick(A2) + tick(B2);
      // the figure on a small plate: on the line where it fits, beside it where the line is short
      const tw = d.text.length * 7 + 14, beside = len < tw + 18 ? 15 : 0, rad = (ang * Math.PI) / 180;
      const gx = r((A2[0] + B2[0]) / 2 + Math.sin(rad) * beside), gy = r((A2[1] + B2[1]) / 2 - Math.cos(rad) * beside);
      g += `<g transform="translate(${gx} ${gy}) rotate(${r(ang)})"><rect x="${-tw / 2}" y="-9.5" width="${tw}" height="19" rx="4.5" fill="rgba(13,16,20,.86)" stroke="rgba(255,255,255,.2)" stroke-width=".8"/><text y=".5" font-size="12" font-weight="600" letter-spacing=".02em" text-anchor="middle" dominant-baseline="central" fill="currentColor" style="font-variant-numeric:tabular-nums" font-family="inherit">${d.text}</text></g>`;
    }
    dimLayer.innerHTML = g;
    const placed: [number, number, number, number][] = [];
    for (const l of labelList) {
      const v = l.at.clone().project(camera);
      let x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      const ok = v.z < 1 && x > -20 && x < w - 40 && y > 10 && y < h - 10;
      l.el.style.display = ok ? "block" : "none";
      if (!ok) continue;
      x = Math.min(x, w - l.el.offsetWidth - 20);
      const ew = l.el.offsetWidth + 18, eh = l.el.offsetHeight + 6;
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
    if (tween) {
      tween.k = Math.min(1, tween.k + dt / 0.55); const e = 1 - Math.pow(1 - tween.k, 3);
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.k >= 1) tween = null;
    }
    controls.update(); renderer.render(scene, camera); overlay();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    setBlock(b) { const first = !block; block = b; build(); wasLift = null; apply(); frame(first); },
    setStep(i) { step = Math.max(0, Math.min(STEPS.length - 1, i)); apply(); },
    setMeasurements(on) { measure = on; },
    resetView: () => frame(),
    state() {
      const shown = G ? (Object.keys(G) as (keyof NonNullable<typeof G>)[]).filter(k => { let o: THREE.Object3D | null = G![k]; while (o && o !== world) { if (!o.visible) return false; o = o.parent; } return true; }) : [];
      return { block: block?.id ?? "", step, shown, bars: G ? G.cage.children.filter(c => (c as THREE.Mesh).geometry instanceof THREE.TubeGeometry).length : 0, labels: labelList.length, dims: measure ? dimLayer.querySelectorAll("text").length : 0 };
    },
    dispose() {
      cancelAnimationFrame(raf); ro?.disconnect(); controls.dispose();
      world?.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      for (const m of [...Object.values(mat), ...barMats.values()]) m.dispose();
      for (const t of [plate, cast]) t.dispose();
      env.dispose(); pmrem.dispose(); room.dispose?.();
      renderer.dispose(); canvas.remove(); dimLayer.remove(); labelLayer.remove(); container.style.background = backdrop;
    }
  };
}
