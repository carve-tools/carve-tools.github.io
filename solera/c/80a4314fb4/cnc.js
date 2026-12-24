// A CNC cortando a chapa, em 3D: pórtico, spindle e fresa seguem o percurso do G-code.
import { THREE, OrbitControls, CutView, Player } from './viewer/viewer.js';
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

// --- Luz ----------------------------------------------------------------------------------------------
// Tudo por fórmula, num passe só, direto na tela: sem mapas de sombra. É o que deixa liso no celular.
const KEY = V(-0.5, -0.42, 0.95).normalize(), shared = { uKey: { value: KEY }, uTool: { value: V() } };
const GLSL = `
  uniform vec3 uTool; // x, y da fresa e altura do cabeçote
  float span(float v, float lo, float hi, float w){ return smoothstep(lo - w, lo + w, v) * (1.0 - smoothstep(hi - w, hi + w, v)); }
  // Quanto da luz chega em p, com o spindle, a placa do carro e a viga no caminho.
  float reach01(vec3 p, float head){
    float h = length(uKey.xy), s = 1.0; vec2 k = uKey.xy / h, q = uTool.xy - p.xy; float a = dot(q, k), z = p.z + a * uKey.z / h - uTool.z;
    s *= 1.0 - 0.85 * (1.0 - head) * (1.0 - smoothstep(30.0, 60.0, length(q - k * a))) * span(z, 66.0, 268.0, 16.0) * smoothstep(8.0, 45.0, a);
    float t = (p.y - uTool.y - 106.0) / -uKey.y; s *= 1.0 - 0.8 * smoothstep(8.0, 30.0, t) * span(p.x + t * uKey.x - uTool.x, -90.0, 90.0, 14.0) * span(p.z + t * uKey.z, 85.0, 275.0, 14.0);
    t = (p.y - uTool.y - 168.0) / -uKey.y; s *= 1.0 - 0.8 * smoothstep(36.0, 60.0, t) * span(p.z + t * uKey.z, 110.0, 235.0, 26.0) * span(p.x + t * uKey.x, -100.0, 1300.0, 14.0);
    return s;
  }
  vec3 screen(vec3 c){ // ajuste ACES de Stephen Hill e sRGB
    c = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * (c * 1.333); c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    c = clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`;
const PAINT = new THREE.ShaderMaterial({
  uniforms: shared, vertexShader: 'attribute vec3 tint, kind; varying vec3 vP, vN, vC, vK; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix) * normal; vC = tint; vK = kind; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `precision highp float; varying vec3 vP, vN, vC, vK; uniform vec3 uKey; ${GLSL}
    // Estúdio: claro em cima, um painel quente do lado da luz e uma faixa fria do outro.
    vec3 room(vec3 r, float rough){
      float w = 0.05 + rough * 0.5; vec2 f = r.xy / max(length(r.xy), 1e-3); float side = 1.0 - r.z * r.z;
      vec3 c = mix(vec3(0.16, 0.155, 0.15), vec3(0.62, 0.64, 0.66), smoothstep(-0.5 - w, 0.7 + w, r.z));
      c += vec3(1.0, 0.95, 0.88) * 2.1 * smoothstep(0.93 - w, 0.93 + w * 0.6, dot(f, vec2(-0.80, -0.60))) * side * (1.0 - rough * 0.7);
      c += vec3(0.88, 0.94, 1.0) * 1.0 * smoothstep(0.95 - w, 0.95 + w * 0.6, dot(f, vec2(0.80, -0.60))) * side * (1.0 - rough * 0.7);
      return c + vec3(1.0, 0.96, 0.9) * 1.6 * smoothstep(0.86 - w, 0.9 + w, dot(r, uKey)) * (1.0 - rough * 0.6); }
    void main(){
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.0) n = -n; vec3 r = reflect(-v, n);
      float light = reach01(vP, vK.z), ao = 1.0;
      if (vK.z > 0.5) { float z = vP.z - uTool.z, near = 1.0 - smoothstep(41.0, 44.0, length(vP.xy - uTool.xy)), a = 85.0 - z, b = 185.0 - z; ao -= near * 0.6 * (step(0.0, a) * exp(-a / 9.0) + step(0.0, b) * exp(-b / 14.0)); light *= ao; }
      float up = 0.5 + 0.5 * n.z, edge = pow(1.0 - max(dot(n, v), 0.0), 5.0);
      vec3 dif = vC * (vec3(1.0, 0.94, 0.86) * 0.8 * max(dot(n, uKey), 0.0) * light + vec3(0.95, 0.98, 1.05) * mix(0.16, 0.6, up) * (0.55 + 0.45 * light) * ao);
      vec3 spec = room(r, vK.y) * mix(vec3(0.04 + 0.3 * edge * (1.0 - vK.y)), vC, vK.x) * (0.45 + 0.55 * light) * ao;
      gl_FragColor = vec4(screen(dif * (1.0 - vK.x) + spec), 1.0); }`,
});
const FLOOR = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(3400, 3000), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 q; float d(vec2 p, vec2 b){ vec2 e = abs(p) - b; return length(max(e, 0.0)) + min(max(e.x, e.y), 0.0); } void main(){ float a = 0.34 * (1.0 - smoothstep(-60.0, 130.0, d(q - vec2(26.0, 22.0), vec2(705.0, 560.0)))) + 0.12 * (1.0 - smoothstep(-100.0, 480.0, d(q - vec2(90.0, 75.0), vec2(705.0, 560.0)))); gl_FragColor = vec4(0.09, 0.1, 0.1, a); }' })); m.position.set(600, 400, -95); m.renderOrder = -1; return m; };

/** Junta as peças que andam juntas numa malha só: um desenho por parte móvel. */
function melt(group, head = 0) {
  const p = [], nn = [], c = [], k = [], id = [], n = new THREE.Vector3(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const o of [...group.children]) {
    o.updateMatrix(); nm.getNormalMatrix(o.matrix); const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, base = p.length / 3, { color, metal, rough } = o.material;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrix); n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); p.push(v.x, v.y, v.z); nn.push(n.x, n.y, n.z); c.push(color.r, color.g, color.b); k.push(metal, rough, head); }
    if (g.index) for (const i of g.index.array) id.push(base + i); else for (let i = 0; i < P.count; i++) id.push(base + i);
    group.remove(o); g.dispose();
  }
  const g = new THREE.BufferGeometry(); for (const [name, a] of [['position', p], ['normal', nn], ['tint', c], ['kind', k]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(id); group.add(new THREE.Mesh(g, PAINT));
}
function machine() {
  const lit = (color, metal, rough) => ({ color: new THREE.Color(color), metal, rough });
  const steel = lit('#e4e7e9', 1, 0.16), alu = lit('#c3c9cb', 0.9, 0.36), paint = lit('#eceeed', 0.05, 0.42), dark = lit('#262c2b', 0.35, 0.42), black = lit('#101213', 0.15, 0.5), board = lit('#7d6a53', 0, 0.9);
  const put = (to, g, m, x, y, z) => { const o = new THREE.Mesh(g); o.material = m; o.position.set(x, y, z); to.add(o); return o; };
  const box = (to, m, x, y, z, w, d, h) => { // cantos quebrados: a luz pega na aresta
    const b = Math.min(2.2, w / 5, d / 5, h / 5), s = new THREE.Shape(); s.moveTo(-w / 2 + b, -d / 2 + b); s.lineTo(w / 2 - b, -d / 2 + b); s.lineTo(w / 2 - b, d / 2 - b); s.lineTo(-w / 2 + b, d / 2 - b); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -h / 2 + b); return put(to, g, m, x, y, z); };
  const turn = (to, m, y, pts, n = 64) => { const o = put(to, new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), n), m, 0, y, 0); o.rotation.x = Math.PI / 2; return o; };
  const round = (to, m, y, r, a, b, r2 = r, n = 40) => { const o = put(to, new THREE.CylinderGeometry(r2, r, b - a, n), m, 0, y, (a + b) / 2); o.rotation.x = Math.PI / 2; return o; };
  const bolt = (to, x, y, z, r = 4) => { const o = put(to, new THREE.CylinderGeometry(r, r, 4, 24), steel, x, y, z); put(to, new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.6, 6), black, x, y - 2.1, z); return o; };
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
  melt(bed); melt(gantry); melt(car); melt(head, 1); melt(spin, 1);
  head.add(spin); car.add(head); gantry.add(car); return { bed, gantry, car, head, spin, all: [bed, gantry] };
}

/** Cavaco e a sombra do spindle na chapa. */
function dust(group) {
  const N = 150, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.8, 0.45), new THREE.MeshBasicMaterial({ color: '#b98f5f' }), N), bits = Array.from({ length: N }, () => ({ life: 0, p: V(), v: V(), s: 0, r: 0 })), o = new THREE.Object3D(); mesh.frustumCulled = false; let next = 0, owed = 0;
  const g = new THREE.PlaneGeometry(1, 1), blob = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 u; void main(){ float d = 1.0 - smoothstep(0.1, 1.0, length(u)); gl_FragColor = vec4(0.05, 0.035, 0.02, 0.42 * d * d); }' })); blob.scale.set(150, 150, 1); blob.renderOrder = 2;
  group.add(mesh, blob);
  return (dt, at, cutting) => {
    blob.position.set(Math.min(1125, Math.max(75, at.x + 14)), Math.min(675, Math.max(75, at.y + 10)), 0.35);
    owed = cutting ? owed + dt * 110 : 0; let moving = false;
    for (; owed >= 1; owed--) { const b = bits[next = (next + 1) % N], a = Math.random() * 2 * Math.PI, f = 50 + Math.random() * 150; b.life = 0.9 + Math.random() * 0.5; b.p.set(at.x + Math.cos(a) * BIT, at.y + Math.sin(a) * BIT, 0.6); b.v.set(Math.cos(a) * f, Math.sin(a) * f, 90 + Math.random() * 210); b.s = 0.9 + Math.random() * 1.7; b.r = Math.random() * 6; }
    bits.forEach((b, i) => { if (b.life > 0) { moving = true; b.life -= dt; b.v.z -= 900 * dt; b.p.addScaledVector(b.v, dt); if (b.p.z < 0.6) { b.p.z = 0.6; b.v.set(0, 0, 0); } else b.r += dt * 12; } o.position.copy(b.p); o.rotation.set(b.r, b.r * 0.7, b.r * 1.3); o.scale.setScalar(b.life > 0 ? b.s * Math.min(1, b.life * 4) : 0); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); }); mesh.instanceMatrix.needsUpdate = true; return moving;
  };
}

/** Palco: câmera e tela, só o que esta cena usa. Desenha apenas quando algo muda e aparece. */
class Stage {
  constructor(canvas, tick) {
    Object.assign(this, { canvas, tick, coarse: matchMedia('(pointer:coarse)').matches, scale: 1, sent: 0, keyDirection: KEY, jitter: new THREE.Vector2(0.5, 0.5), content: new THREE.Scene(), camera: new THREE.PerspectiveCamera(28, 1, 20, 12000) });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); this.renderer.setClearColor(0, 0); this.camera.up.set(0, 0, 1); this.camera.position.set(0, -900, 700);
    this.controls = Object.assign(new OrbitControls(this.camera, canvas), { enableDamping: true, dampingFactor: 0.14, rotateSpeed: 0.85, enableZoom: false, enablePan: false, maxPolarAngle: 1.5 }); canvas.style.touchAction = 'pan-y'; this.controls.addEventListener('start', () => { this.flight = null; });
    let last = performance.now(); this.loop = (at) => { if (this.sent && at - this.sent < 10) return; const dt = Math.min(0.1, Math.max(0, at - last) / 1000); last = at; this.#frame(dt, at); }; // 120 Hz: não gasta o dobro
    new IntersectionObserver((all) => { this.renderer.setAnimationLoop(all.at(-1).isIntersecting ? this.loop : null); }).observe(canvas); this.resize();
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement ?? {}; if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.coarse ? 1.5 : 2) * this.scale); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.draw = true;
  }
  #frame(dt, at) {
    let busy = this.tick(dt); const f = this.flight;
    if (f) { f.t = Math.min(1, f.t + dt / f.seconds); const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2; this.#aim(f.a.target.clone().lerp(f.b.target, e), f.a.dir.clone().lerp(f.b.dir, e).normalize(), f.a.distance * (f.b.distance / f.a.distance) ** e); if (f.t >= 1) this.flight = null; busy = true; }
    if (this.controls.update()) busy = true;
    if (busy || this.draw) { this.draw = false; this.renderer.render(this.content, this.camera); this.sent = at; }
  }
  #aim(target, dir, distance) { this.controls.target.copy(target); this.camera.position.copy(target).addScaledVector(dir, distance); this.draw = true; }
  /** Câmera que faz os pontos caberem, olhando de `dir`. */
  frame(points, dir, seconds) {
    dir.normalize(); const right = V().crossVectors(this.camera.up, dir).normalize(), up = V().crossVectors(dir, right), target = new THREE.Box3().setFromPoints(points).getCenter(V()), ty = Math.tan(this.camera.fov * Math.PI / 360) * 0.93, tx = ty * this.camera.aspect;
    const flat = points.map((p) => { const q = p.clone().sub(target); return [q.dot(right), q.dot(up), q.dot(dir)]; }); let distance = 1, cx = 0, cy = 0;
    for (let pass = 0; pass < 6; pass++) {
      distance = Math.max(...flat.map(([x, y, z]) => z + Math.max(Math.abs(x - cx) / tx, Math.abs(y - cy) / ty))); const u = flat.map(([x, , z]) => (x - cx) / (distance - z)), w = flat.map(([, y, z]) => (y - cy) / (distance - z));
      cx += (Math.min(...u) + Math.max(...u)) / 2 * distance; cy += (Math.min(...w) + Math.max(...w)) / 2 * distance;
    }
    target.addScaledVector(right, cx).addScaledVector(up, cy); this.flight = null; if (seconds <= 0 || matchMedia('(prefers-reduced-motion:reduce)').matches) return this.#aim(target, dir, distance);
    const off = this.camera.position.clone().sub(this.controls.target), d = off.length(); this.flight = { t: 0, seconds, a: { target: this.controls.target.clone(), dir: off.normalize(), distance: d }, b: { target, dir, distance } };
  }
}

/** Uma cena para as duas chapas. `tell` recebe o tempo a cada mudança. */
export class Cnc {
  constructor(canvas) {
    this.at = V(); const stage = this.stage = new Stage(canvas, (dt) => this.tick(dt)); this.viewer = { stage, stop() {} };
    this.m = machine(); this.fx = new THREE.Group(); this.dust = dust(this.fx); stage.content.add(FLOOR(), ...this.m.all, this.fx);
    new ResizeObserver(() => { if (canvas.isConnected) { stage.resize(); this.look(this.near, 0); } }).observe(canvas.parentElement);
  }
  /** Libera a chapa: fora da aba, sobra só a máquina parada. */
  rest() { this.turn = {}; this.playing = false; this.want = null; this.view?.dispose(); this.view = this.player = null; }
  /** Prepara em pedaços de poucos milissegundos, para a página não travar. Devolve false se mudou de chapa no meio. */
  async load(cut, start, tell) {
    this.rest(); const turn = this.turn; let t = performance.now();
    const breathe = async () => { if (performance.now() - t > 7) { await new Promise((r) => setTimeout(r)); t = performance.now(); } return turn !== this.turn; };
    const prog = await program(cut, breathe); if (!prog) return false; const player = new Player(prog, SHEET, BIT, this.stage.coarse ? 1700 : 2400); player.every = prog.duration / 5;
    while (player.time < start - 1e-6) { player.seek(start, 6); if (await breathe()) return false; }
    this.prog = prog; this.player = player; this.view = new CutView(this.stage, this.player, { material: 'mdf' }); this.view.tool.visible = false; this.dress(this.view.material); this.stage.content.add(this.view.group);
    this.load1 = this.count = 0; this.tell = tell; this.want = null; this.place(); this.look(true, 0); return true;
  }
  /** A chapa usa a mesma luz: sombra da máquina por fórmula e cor já pronta para a tela. */
  dress(m) {
    m.uniforms.uCut.value.set(0.8, 0.73, 0.64); m.uniforms.uTool = shared.uTool; const swap = (a, b) => { if (!m.fragmentShader.includes(a)) throw new Error('chapa: ' + a); m.fragmentShader = m.fragmentShader.replace(a, b); };
    // Longe de qualquer corte não há fresta para escurecer: pula as contas de canto.
    swap('for (int i = 0; i < 10; i++) { float ang', 'bool plain = first && top && dep(p.xy + vec2(9.0, 0.0)) + dep(p.xy - vec2(9.0, 0.0)) + dep(p.xy + vec2(0.0, 9.0)) + dep(p.xy - vec2(0.0, 9.0)) + dep(p.xy + vec2(4.5)) + dep(p.xy - vec2(4.5)) + dep(p.xy + vec2(4.5, -4.5)) + dep(p.xy + vec2(-4.5, 4.5)) < 0.01;\n          if (!plain) for (int i = 0; i < 10; i++) { float ang');
    swap('void main(){', GLSL + '\nvoid main(){'); swap('max(dot(n, kd), 0.0) * sh', 'max(dot(n, kd), 0.0) * sh * reach01(p, 0.0)'); swap('vec4(col * light, 1.0)', 'vec4(screen(col * light), 1.0)');
  }
  get time() { return this.want ?? this.player.time; }
  seek(t) { this.want = t; }
  play(on) { if (on && this.player.time >= this.prog.duration - 0.01) this.want = 0; this.playing = on; this.tell(); }
  place() { const p = this.view.update(), { gantry, car, head } = this.m; gantry.position.y = p.y; car.position.x = p.x; head.position.z = p.z; shared.uTool.value.set(p.x, p.y, p.z); this.now = p; return p; }
  /** De perto, a câmera acompanha a fresa; de longe, mostra a máquina toda. */
  look(near, seconds = 0.9) {
    if (!this.player) return; this.near = near; const { x, y } = this.now, { clientWidth: w, clientHeight: h } = this.stage.canvas.parentElement, s = this.stage; if (!w || !h) return; this.at.set(x, y, 0);
    const pts = near ? [V(x - 78, y - 40, -8), V(x + 78, y - 40, -8), V(x - 50, y, 118), V(x + 50, y, 118), V(x, y - 66, 0)] : [V(-120, -170, -94), V(1320, -170, -94), V(-100, 900, 0), V(1300, 900, 0), V(0, 500, 250), V(1200, 500, 250), V(0, 800, 330), V(1200, 800, 330)];
    s.frame(pts, near ? V(-0.62, -1, 0.56) : V(-0.42, -1, 0.92), seconds);
  }
  /** Quadros demorando: menos pixels enquanto corta, se isso ajudar. Parado, volta tudo. */
  pace(dt, on) {
    const s = this.stage, set = (v) => { if (s.scale !== v) { s.scale = v; s.resize(); } }; this.fit ??= 1;
    if (!on) { this.count = 0; this.seen = null; return set(1); }
    set(this.fit); if (s.sent === this.seen) return; const gap = this.seen ? s.sent - this.seen : 0; this.seen = s.sent; if (gap > 0 && gap < 250) { this.load1 += gap; this.count++; } if (this.count < 40) return;
    const avg = this.load1 / this.count; this.load1 = this.count = 0; if (this.settled) return;
    if (this.before && avg > this.before * 0.93) { this.fit = this.last1; this.settled = true; } // não ajudou: devolve a nitidez
    else if (avg > 21 && this.fit > 0.6) { this.before = avg; this.last1 = this.fit; this.fit = Math.max(0.6, this.fit * 0.8); }
    else this.before = 0;
  }
  /** Distância entre a fresa e o centro da câmera: nos saltos longos o corte espera a câmera chegar. */
  lag() { return this.stage.flight ? 0 : Math.hypot(this.now.x - this.at.x, this.now.y - this.at.y); }
  /** Quantas vezes mais rápido que a máquina, sem a fresa saltar na tela: freia na hora, acelera aos poucos. */
  rate(dt) {
    const { moves } = this.prog, base = this.near ? 7 * Math.min(1, Math.max(0.04, 1.25 - this.lag() / 45)) : 28, cap = this.near ? 260 : 650, end = this.player.time + dt * base; let fast = 0;
    for (let i = this.player.index; i < moves.length && moves[i].t0 < end; i++) { const m = moves[i]; fast = Math.max(fast, m.l / Math.max(m.t1 - m.t0, 1e-3)); }
    const goal = Math.min(base, cap / Math.max(fast, 1e-3)); return this.now1 = Math.min(goal, (this.now1 ?? goal) + (goal - (this.now1 ?? goal)) * (1 - Math.exp(-dt * 6)));
  }
  tick(dt) {
    if (!this.player || !this.stage.canvas.isConnected) return false; const { player: p, prog } = this; let busy = false;
    if (this.want !== null) { p.seek(this.want, 24); if (Math.abs(p.time - this.want) < 1e-6 || p.time >= prog.duration) this.want = null; busy = true; }
    else if (this.playing) { p.seek(Math.min(prog.duration, p.time + dt * this.rate(dt)), 12); if (p.time >= prog.duration - 1e-6) this.playing = false; busy = true; }
    if (busy) { this.place(); this.told = (this.told ?? 0) + dt; if (this.told > 0.2 || !this.playing) { this.told = 0; this.tell(); } }
    if (this.playing) this.m.spin.rotation.z -= dt * 34;
    if (this.near && !this.stage.flight) { const k = 1 - Math.exp(-dt * 7), d = V(this.now.x - this.at.x, this.now.y - this.at.y, 0); if (d.lengthSq() > 0.01) { d.multiplyScalar(k); this.at.add(d); this.stage.controls.target.add(d); this.stage.camera.position.add(d); busy = true; } } else if (this.near) this.at.set(this.now.x, this.now.y, 0);
    if (this.dust(dt, this.now, this.playing && this.now.z < 0)) busy = true;
    this.pace(dt, busy && this.playing); return busy;
  }
}
