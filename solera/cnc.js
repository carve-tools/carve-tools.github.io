// A CNC cortando a chapa, em 3D: pórtico, spindle e fresa seguem o percurso do G-code.
import { Viewer, THREE, light, CutView, Player } from './viewer/viewer.js';
const BIT = 3.175, SHEET = { x: 0, y: 0, w: 1200, h: 750, t: 19.5 }, V = (...a) => new THREE.Vector3(...a);

/** Suaviza o contorno, que vem em passos de 1 mm. */
function smooth(p) {
  const q = [p[0], p[1]]; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dy = p[i + 1] - p[i - 1], n = Math.max(1, Math.round(Math.hypot(dx, dy))); for (let k = 1; k <= n; k++) q.push(p[i - 2] + dx * k / n, p[i - 1] + dy * k / n); }
  const n = q.length / 2, s = Math.min(3, n / 26), w = Math.ceil(s * 2.2), out = []; if (n < 8) return q;
  for (let i = 0; i < n; i++) { let x = 0, y = 0, sum = 0; const m = Math.min(w, i, n - 1 - i); for (let k = -m; k <= m; k++) { const g = Math.exp(-k * k / (2 * s * s)); x += q[2 * (i + k)] * g; y += q[2 * (i + k) + 1] * g; sum += g; } if (i % 2 === 0 || i === n - 1) out.push(x / sum, y / sum); }
  return out;
}
/** Furos: os pontos arredondados voltam para um círculo certo. */
function holes(p) {
  const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0; if (Math.abs(w - h) > 1 || w > 34 || w < 3) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, r = (w + h) / 4, on = xs.filter((x, i) => Math.abs(Math.hypot(x - cx, ys[i] - cy) - r) < 1.1).length; if (on < xs.length * 0.4 || w > 12 && on < 24) return null;
  const out = [], loops = w > 9 ? [r * 0.5, r] : [r]; for (const k of loops) for (let i = 0; i <= 40; i++) out.push(cx + Math.cos(i * Math.PI / 20) * k, cy + Math.sin(i * Math.PI / 20) * k); return out;
}
/** Trechos resumidos da página para movimentos da máquina, com subida, deslocamento e descida entre eles. */
async function program({ runs, time }, breathe) {
  const moves = []; let at = [0, 0, 25], now = 0;
  const go = (pts, t1) => { let L = 0; const seg = pts.map((p) => { const l = Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]), m = { x0: at[0], y0: at[1], z0: at[2], x1: p[0], y1: p[1], z1: p[2], l }; at = p; L += l; return m; }); const d = t1 - now; for (const m of seg) { m.t0 = now; now += L ? d * m.l / L : 0; m.t1 = now; m.rapid = false; if (m.l > 1e-6) moves.push(m); } now = t1; if (moves.length) moves.at(-1).t1 = t1; };
  for (const [a, b, z, p] of runs) {
    if (await breathe()) return null;
    const q = holes(p) ?? smooth(p), s = [q[0], q[1]], far = Math.hypot(s[0] - at[0], s[1] - at[1]), start = Math.max(a, now + Math.min((b - now) * 0.4, far > 3 ? 1.6 : 0.5));
    go(far > 3 ? [[at[0], at[1], 8], [...s, 8], [...s, z]] : [[...s, z]], start);
    const line = []; for (let i = 2; i < q.length; i += 2) line.push([q[i], q[i + 1], z]); if (line.length) go(line, Math.max(b, now + 0.1));
  }
  go([[at[0], at[1], 40]], Math.max(time, now + 0.5)); return { moves, duration: now, pauses: [], ops: [] };
}

/** Junta as peças que andam juntas: uma malha por material, em vez de dezenas de desenhos por quadro. */
function melt(group, material) {
  const sets = new Map(), n = new THREE.Vector3(), v = new THREE.Vector3(), nm = new THREE.Matrix3(); group.updateMatrixWorld(true); const back = group.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  for (const o of group.children.filter((c) => c.isMesh)) {
    const key = material ?? o.material, s = sets.get(key) ?? { p: [], n: [], i: [] }, g = o.geometry, P = g.attributes.position, N = g.attributes.normal, base = s.p.length / 3; sets.set(key, s); m.multiplyMatrices(back, o.matrixWorld); nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); s.p.push(v.x, v.y, v.z); s.n.push(n.x, n.y, n.z); }
    if (g.index) for (const i of g.index.array) s.i.push(base + i); else for (let i = 0; i < P.count; i++) s.i.push(base + i);
    group.remove(o); g.dispose();
  }
  return [...sets].map(([mat, s]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(s.n, 3)); g.setIndex(s.i); const o = new THREE.Mesh(g, mat); group.add(o); return o; });
}
/** `rough`: a versão simples, que só serve para fazer sombra. */
function machine(rough = false) {
  const lit = (color, metalness, roughness) => { const m = new THREE.MeshStandardMaterial({ color, metalness, roughness }); m.onBeforeCompile = light; m.customProgramCacheKey = () => 'luz'; return m; };
  const steel = lit('#e4e7e9', 1, 0.16), alu = lit('#c3c9cb', 0.9, 0.36), paint = lit('#eceeed', 0.05, 0.42), dark = lit('#262c2b', 0.35, 0.42), black = lit('#101213', 0.15, 0.5), board = lit('#7d6a53', 0, 0.9);
  const put = (to, g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); to.add(o); return o; };
  const box = (to, m, x, y, z, w, d, h) => { // cantos quebrados: a luz pega na aresta
    if (rough) return put(to, new THREE.BoxGeometry(w, d, h), m, x, y, z);
    const b = Math.min(2.2, w / 5, d / 5, h / 5), s = new THREE.Shape(); s.moveTo(-w / 2 + b, -d / 2 + b); s.lineTo(w / 2 - b, -d / 2 + b); s.lineTo(w / 2 - b, d / 2 - b); s.lineTo(-w / 2 + b, d / 2 - b); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -h / 2 + b); return put(to, g, m, x, y, z); };
  const turn = (to, m, y, pts, n = rough ? 16 : 72) => { const o = put(to, new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), n), m, 0, y, 0); o.rotation.x = Math.PI / 2; return o; };
  const round = (to, m, y, r, a, b, r2 = r, n = rough ? 12 : 56) => { const o = put(to, new THREE.CylinderGeometry(r2, r, b - a, n), m, 0, y, (a + b) / 2); o.rotation.x = Math.PI / 2; return o; };
  const bolt = (to, x, y, z, r = 4) => { if (rough) return; const o = put(to, new THREE.CylinderGeometry(r, r, 4, 24), steel, x, y, z); put(to, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.6, 6), black, x, y - 2.1, z); return o; };
  const bed = new THREE.Group(), gantry = new THREE.Group(), car = new THREE.Group(), head = new THREE.Group(), spin = new THREE.Group();
  // Mesa, longarinas e trilhos
  box(bed, board, 600, 375, -29.6, 1290, 860, 20); box(bed, alu, 600, 375, -62, 1330, 900, 44);
  for (const x of [-92, 1292]) { box(bed, dark, x, 400, -62, 60, 1150, 64); box(bed, steel, x, 400, -25, 20, 1130, 12); }
  // Pórtico: anda em Y
  for (const x of [-92, 1292]) { box(gantry, dark, x, 128, -8, 66, 170, 24); box(gantry, dark, x, 150, 118, 22, 118, 232); }
  box(gantry, paint, 600, 168, 172, 1364, 62, 118); box(gantry, black, 600, 136.4, 172, 1330, 2, 20); for (const z of [134, 210]) { box(gantry, dark, 600, 134, z, 1330, 6, 24); box(gantry, steel, 600, 128, z, 1330, 14, 13); } box(gantry, black, 600, 184, 241, 1300, 34, 18);
  // Carro: anda em X. Cabeçote: anda em Z.
  for (const z of [134, 210]) for (const x of [-56, 56]) box(car, alu, x, 122, z, 52, 22, 32);
  box(car, dark, 0, 106, 180, 180, 14, 190); for (const x of [-46, 46]) box(car, steel, x, 96, 190, 13, 10, 236); for (const x of [-78, 78]) for (const z of [104, 180, 256]) bolt(car, x, 98, z);
  box(car, black, 0, 112, 318, 60, 60, 74); box(car, dark, 0, 104, 278, 112, 40, 14);
  box(head, dark, 0, 80, 150, 126, 18, 180);
  for (const z of [100, 200]) { box(head, dark, 0, 58, z, 118, 34, 30); turn(head, dark, 0, [[40.2, z - 15], [51, z - 15], [53, z - 13], [53, z + 13], [51, z + 15], [40.2, z + 15]]); for (const x of [-48, 48]) bolt(head, x, 41, z, 4.5); }
  turn(head, steel, 0, [[0, 66], [24, 66], [26, 67], [33, 74], [38.5, 76], [40, 78], [40, 88], [39, 88.6], [39, 90], [40, 90.6], [40, 236], [39, 236.6], [39, 238], [40, 238.6], [40, 250], [38, 253], [0, 253]]);
  turn(head, black, 0, [[40.3, 134], [40.6, 134.5], [40.6, 165.5], [40.3, 166]]); turn(head, dark, 0, [[0, 253], [36, 253], [37, 254], [37, 264], [34, 268], [0, 268]]); round(head, black, 0, 9, 266, 296);
  const hose = new THREE.CatmullRomCurve3([V(0, 0, 292), V(0, 6, 352), V(26, 70, 388), V(60, 150, 330), V(74, 184, 250)]); put(head, new THREE.TubeGeometry(hose, 40, 7, 12), black, 0, 0, 0);
  // Pinça e fresa: giram
  turn(spin, steel, 0, [[0, 55], [15, 55], [15, 67], [0, 67]]); turn(spin, alu, 0, [[4, 33], [10.5, 33], [12, 34], [17, 39.5], [17.5, 41], [17.5, 55], [16.5, 56.5], [0, 56.5]]); turn(spin, steel, 0, [[3, 31.6], [7, 31.6], [7.6, 32.4], [7.6, 34], [3, 34]]);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, o = box(spin, black, Math.cos(a) * 16.4, Math.sin(a) * 16.4, 48.5, 3, 5, 11); o.rotation.z = a; }
  round(spin, steel, 0, BIT, 23.6, 33);
  { // Topo reto de dois cortes: a seção gira ao longo da altura
    const n = 44, k = 44, p = [], id = []; for (let j = 0; j <= k; j++) { const z = 24 * j / k, tw = j / k * 7.2; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, f = ((a % Math.PI) + Math.PI) % Math.PI / Math.PI, r = BIT * (f < 0.42 ? 1 : 0.52 + 0.48 * Math.pow(Math.abs((f - 0.42) / 0.58 * 2 - 1), 1.6)); p.push(Math.cos(a + tw) * r, Math.sin(a + tw) * r, z); } }
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; id.push(a, b, a + n, b, b + n, a + n); }
    const c = p.length / 3; p.push(0, 0, 0.4); for (let i = 0; i < n; i++) id.push(c, (i + 1) % n, i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(id); g.computeVertexNormals(); put(spin, g, steel, 0, 0, 0);
  }
  if (rough) { head.add(...spin.children); return { bed, gantry, car, head }; }
  // Quem faz sombra é a versão simples, sem aparecer: uma malha por parte móvel.
  const unseen = new THREE.MeshBasicMaterial({ visible: false }), plain = machine(true), parts = { bed, gantry, car, head };
  melt(spin); for (const k in parts) { melt(parts[k]); const [s] = melt(plain[k], unseen); s.castShadow = true; parts[k].add(s); }
  head.add(spin); car.add(head); gantry.add(car); return { bed, gantry, car, head, spin, all: [bed, gantry] };
}

/** Cavaco e a sombra do spindle na chapa. */
function dust(group) {
  const N = 150, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.8, 0.45), new THREE.MeshBasicMaterial({ color: '#b98f5f' }), N), bits = Array.from({ length: N }, () => ({ life: 0, p: V(), v: V(), s: 0, r: 0 })), o = new THREE.Object3D(); mesh.frustumCulled = false; let next = 0, owed = 0;
  const g = new THREE.PlaneGeometry(1, 1), blob = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; void main(){ float d = 1.0 - smoothstep(0.1, 1.0, length(u)); gl_FragColor = vec4(0.05, 0.035, 0.02, 0.5 * d * d); }' })); blob.scale.set(150, 150, 1); blob.renderOrder = 2;
  group.add(mesh, blob);
  return (dt, at, cutting) => {
    blob.position.set(Math.min(1125, Math.max(75, at.x + 14)), Math.min(675, Math.max(75, at.y + 10)), 0.35);
    owed = cutting ? owed + dt * 110 : 0; let moving = false;
    for (; owed >= 1; owed--) { const b = bits[next = (next + 1) % N], a = Math.random() * 2 * Math.PI, f = 50 + Math.random() * 150; b.life = 0.9 + Math.random() * 0.5; b.p.set(at.x + Math.cos(a) * BIT, at.y + Math.sin(a) * BIT, 0.6); b.v.set(Math.cos(a) * f, Math.sin(a) * f, 90 + Math.random() * 210); b.s = 0.9 + Math.random() * 1.7; b.r = Math.random() * 6; }
    bits.forEach((b, i) => { if (b.life > 0) { moving = true; b.life -= dt; b.v.z -= 900 * dt; b.p.addScaledVector(b.v, dt); if (b.p.z < 0.6) { b.p.z = 0.6; b.v.set(0, 0, 0); } else b.r += dt * 12; } o.position.copy(b.p); o.rotation.set(b.r, b.r * 0.7, b.r * 1.3); o.scale.setScalar(b.life > 0 ? b.s * Math.min(1, b.life * 4) : 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.instanceMatrix.needsUpdate = true; return moving;
  };
}

/** Uma cena para as duas chapas. `tell` recebe o tempo a cada mudança. */
export class Cnc {
  constructor(canvas) {
    this.viewer = new Viewer(canvas, { background: '#f4f6f6', edge: '#d3d9d9', accent: '#f15a30' }); const { stage } = this.viewer; this.stage = stage; stage.queue = 2; stage.gap = 10; stage.lighting.resize(512);
    this.m = machine(); this.fx = new THREE.Group(); this.dust = dust(this.fx); stage.content.add(...this.m.all, this.fx);
    stage.setBounds(new THREE.Box3(V(-130, -60, -94), V(1330, 960, 300))); this.at = V(); this.off = stage.onTick((dt) => this.tick(dt));
    new ResizeObserver(() => { if (canvas.isConnected) this.look(this.near, 0); }).observe(canvas.parentElement);
  }
  /** Libera a chapa: fora da aba, sobra só a máquina parada. */
  rest() { this.turn = {}; this.playing = false; this.want = null; this.view?.dispose(); this.view = this.player = null; }
  /** Prepara em pedaços de poucos milissegundos, para a página não travar. Devolve false se mudou de chapa no meio. */
  async load(cut, start, tell) {
    this.rest(); const turn = this.turn; let t = performance.now();
    const breathe = async () => { if (performance.now() - t > 7) { await new Promise((r) => setTimeout(r)); t = performance.now(); } return turn !== this.turn; };
    const prog = await program(cut, breathe); if (!prog) return false; const player = new Player(prog, SHEET, BIT, this.stage.coarse ? 1700 : 2400); player.every = prog.duration / 5;
    while (player.time < start - 1e-6) { player.seek(start, 6); if (await breathe()) return false; }
    this.prog = prog; this.player = player; this.view = new CutView(this.stage, this.player, { material: 'mdf' }); this.view.tool.visible = false; this.view.material.uniforms.uCut.value.set(0.8, 0.73, 0.64); this.stage.content.add(this.view.group);
    this.load1 = this.count = 0; this.tell = tell; this.want = null; this.place(); this.look(true, 0); this.stage.restart(); return true;
  }
  get time() { return this.want ?? this.player.time; }
  seek(t) { this.want = t; this.stage.wake(); }
  play(on) { if (on && this.player.time >= this.prog.duration - 0.01) this.want = 0; this.playing = on; this.stage.wake(); this.tell(); }
  place() { const p = this.view.update(), { gantry, car, head } = this.m; gantry.position.y = p.y; car.position.x = p.x; head.position.z = p.z; this.now = p; return p; }
  /** De perto, a câmera acompanha a fresa; de longe, mostra a máquina toda. */
  look(near, seconds = 0.9) {
    if (!this.player) return; this.near = near; const { x, y } = this.now, { clientWidth: w, clientHeight: h } = this.stage.canvas.parentElement, s = this.stage; if (!w || !h) return; this.at.set(x, y, 0); this.fly = seconds;
    const pts = near ? [V(x - 78, y - 40, -8), V(x + 78, y - 40, -8), V(x - 50, y, 118), V(x + 50, y, 118), V(x, y - 66, 0)] : [V(-120, -170, -94), V(1320, -170, -94), V(-100, 900, 0), V(1300, 900, 0), V(0, 500, 250), V(1200, 500, 250), V(0, 800, 330), V(1200, 800, 330)];
    s.padding = [0, 0, 0, 0]; s.framePoints(pts, near ? V(-0.62, -1, 0.56) : V(-0.42, -1, 0.92), seconds);
  }
  /** Quadros demorando: menos pixels enquanto corta, se isso ajudar. Parado, volta tudo. */
  pace(dt, on) {
    const s = this.stage, set = (v) => { if ((s.scale ?? 1) !== v) { s.scale = v; s.resize(); } }; this.fit ??= 1;
    if (!on) { this.count = 0; this.seen = null; return set(1); }
    set(this.fit); if (s.sent === this.seen) return; const gap = this.seen ? s.sent - this.seen : 0; this.seen = s.sent; if (gap > 0 && gap < 250) { this.load1 += gap; this.count++; } if (this.count < 40) return;
    const avg = this.load1 / this.count; this.load1 = this.count = 0; if (this.settled) return;
    if (this.before && avg > this.before * 0.93) { this.fit = this.last1; this.settled = true; } // não ajudou: devolve a nitidez
    else if (avg > 21 && this.fit > 0.6) { this.before = avg; this.last1 = this.fit; this.fit = Math.max(0.6, this.fit * 0.8); }
    else this.before = 0;
  }
  /** Distância entre a fresa e o centro da câmera: nos saltos longos o corte espera a câmera chegar. */
  lag() { return this.stage.flight ? 0 : Math.hypot(this.now.x - this.at.x, this.now.y - this.at.y); }
  tick(dt) {
    dt = Math.max(0, dt); // o primeiro quadro pode vir com o relógio um pouco atrás
    if (!this.player || !this.stage.canvas.isConnected) return false; const { player: p, prog } = this; let busy = false;
    if (this.want !== null) { p.seek(this.want, 24); if (Math.abs(p.time - this.want) < 1e-6 || p.time >= prog.duration) this.want = null; busy = true; }
    else if (this.playing) { p.seek(Math.min(prog.duration, p.time + dt * (this.near ? 7 * Math.min(1, Math.max(0.04, 1.25 - this.lag() / 45)) : 60)), 12); if (p.time >= prog.duration - 1e-6) this.playing = false; busy = true; }
    if (busy) { this.place(); this.told = (this.told ?? 0) + dt; if (this.told > 0.2 || !this.playing) { this.told = 0; this.tell(); } }
    if (this.playing) this.m.spin.rotation.z -= dt * 34;
    if (this.near && !this.stage.flight) { const k = 1 - Math.exp(-dt * 7), d = V(this.now.x - this.at.x, this.now.y - this.at.y, 0); if (d.lengthSq() > 0.01) { d.multiplyScalar(k); this.at.add(d); this.stage.controls.target.add(d); this.stage.camera.position.add(d); busy = true; } } else if (this.near) this.at.set(this.now.x, this.now.y, 0);
    if (this.dust(dt, this.now, this.playing && this.now.z < 0)) busy = true;
    this.pace(dt, busy && this.playing); if (busy) this.stage.touch(); return busy;
  }
}
