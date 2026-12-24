// "O que vem no pacote": cada aba mostra o conteúdo de verdade; do manual e da planta em folhas, só uma amostra.
import { at, lang, number, say } from './idioma.js';
import { current, follow } from './modelo.js';
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)], pad = (n) => String(n).padStart(2, '0');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, stage = $('#palco'), show = $('#mostra'), strip = $('#itens'), tools = $('#comandos'), text = $('#legenda');
const clock = (t, s = Math.round(t / 60) * 60) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${pad(Math.floor(s % 3600 / 60))}` : `${Math.floor(s / 60)} min`);
let version = 'cor', stop = () => {}, viewer, data, now = { tab: 'planta', item: 0 };
const loading = new Map(), files = async () => { const { id } = current(); if (!loading.has(id)) loading.set(id, read(id).catch((e) => { loading.delete(id); throw e; })); const d = await loading.get(id); if (current().id === id) data = d; return current().id === id; };
const read = (id) => fetch(at(`pacote/${id}.json?v=80a4314fb4`)).then((r) => r.json()).then((d) => { for (const x of d.dxf) { const c = x.layers.filter(([n]) => n.startsWith('CONCAVIDADE')); if (c.length) x.layers = [...x.layers.filter((l) => !c.includes(l)), ['CONCAVIDADE', c.map((l) => l[1]).join('')]]; } return d; });

// --- Folhas: ajusta à tela; um toque amplia, e arrastar move ------------------------------------
function sheet(src, w, h, alt, big = 1700, photo = false) {
  show.innerHTML = `<div class="sheet${photo ? ' photo' : ''}"><img src="${src}" width="${w}" height="${h}" alt="${alt}" draggable="false"></div>`;
  const box = show.firstElementChild, img = box.firstElementChild, zoom = document.createElement('button'); let on = false, drag = null, moved = 0;
  const set = (v, fx = 0.5, fy = 0.3) => { on = v; box.classList.toggle('zoom', on); zoom.textContent = say(on ? 'Ver inteira' : 'Ampliar'); img.style.width = on ? `${Math.max(big, box.clientWidth * 1.6)}px` : ''; if (on) { box.scrollLeft = img.offsetWidth * fx - box.clientWidth / 2; box.scrollTop = img.offsetHeight * fy - box.clientHeight / 2; } };
  zoom.onclick = () => set(!on); if (!photo) { tools.append(zoom); set(false); }
  box.onclick = (e) => { if (photo || moved > 6) return; const r = img.getBoundingClientRect(); set(!on, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  box.onpointerdown = (e) => { moved = 0; if (on && e.pointerType === 'mouse') drag = [e.clientX, e.clientY, box.scrollLeft, box.scrollTop]; };
  box.onpointermove = (e) => { if (!drag) return; const x = e.clientX - drag[0], y = e.clientY - drag[1]; moved = Math.max(moved, Math.hypot(x, y)); box.scrollLeft = drag[2] - x; box.scrollTop = drag[3] - y; };
  box.onpointerup = box.onpointerleave = () => { drag = null; };
}

// --- G-code: a fresa percorrendo a chapa --------------------------------------------------------
async function machine(k) {
  if (!await files() || now.tab !== 'corte' || now.item !== k) return; const c = data.cuts[k]; let t = calm ? c.time : 0, play = !calm, frame = 0, last = 0, drawn = 0, upto = 0;
  show.innerHTML = '<div class="machine"><canvas aria-label="' + say('Simulação do corte da chapa') + '"></canvas><div class="run"><button></button><input type="range" min="0" max="1000" value="0" aria-label="' + say('Momento do corte') + '"><p></p></div></div>';
  const cv = $('canvas', show), g = cv.getContext('2d'), btn = $('button', show), bar = $('input', show), note = $('p', show), base = document.createElement('canvas'), b = base.getContext('2d'); let s = 1;
  const wide = 1230, high = 780, depth = (z) => { const f = Math.min(1, -z / 19.5); return `rgb(${[168, 126, 78].map((v, i) => Math.round(v + ([52, 36, 24][i] - v) * f)).join()})`; };
  const wipe = () => { b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, base.width, base.height); b.setTransform(s, 0, 0, -s, 15 * s, 765 * s); b.fillStyle = '#cda877'; b.fillRect(0, 0, 1200, 750); b.lineCap = b.lineJoin = 'round'; b.lineWidth = 6.35; upto = 0; drawn = 0; };
  const part = (r, k0, k1) => { // desenha o trecho entre duas frações do comprimento e devolve a ponta
    const p = r[3]; let L = r.len; if (L === undefined) { L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); r.len = L; }
    let at = 0, x = p[0], y = p[1]; b.strokeStyle = depth(r[2]); b.beginPath(); let pen = false;
    for (let i = 2; i < p.length; i += 2) { const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), a0 = Math.max(0, k0 * L - at), a1 = Math.min(l, k1 * L - at); if (a1 >= a0 && l) { const f = (a) => [p[i - 2] + (p[i] - p[i - 2]) * a / l, p[i - 1] + (p[i + 1] - p[i - 1]) * a / l]; if (!pen) { b.moveTo(...f(a0)); pen = true; } [x, y] = f(a1); b.lineTo(x, y); } at += l; if (at > k1 * L) break; }
    if (!pen) { b.moveTo(x, y); b.lineTo(x + 0.01, y); } b.stroke(); return [x, y];
  };
  let tip = [0, 0];
  const draw = () => {
    if (t < drawn) wipe();
    for (let i = upto; i < c.runs.length; i++) { const r = c.runs[i]; if (r[0] > t) break; const d = Math.max(0.01, r[1] - r[0]), k1 = Math.min(1, (t - r[0]) / d); tip = part(r, Math.max(0, Math.min(1, (drawn - r[0]) / d)), k1); if (k1 >= 1) upto = i + 1; else break; }
    drawn = t; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.drawImage(base, 0, 0);
    if (t < c.time) { g.beginPath(); g.arc((tip[0] + 15) * s, (765 - tip[1]) * s, 11 * s, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3 * s; g.strokeStyle = '#14232f'; g.stroke(); }
    const op = c.ops.findLast((o) => o[0] <= t)?.[lang === 'en' ? 2 : 1] ?? ''; note.textContent = t >= c.time ? say('Pronto: {0} de corte', clock(c.time)) : say('{0} de {1} · {2}', clock(t), clock(c.time), op); bar.value = t / c.time * 1000; btn.textContent = say(play ? 'Pausar' : t >= c.time ? 'Ver de novo' : 'Continuar');
  };
  const fit = () => { const w = cv.clientWidth * Math.min(2, devicePixelRatio || 1); if (!w) return; s = w / wide; cv.width = base.width = w; cv.height = base.height = Math.round(high * s); wipe(); draw(); };
  const loop = (at) => { frame = requestAnimationFrame(loop); const dt = Math.min(0.1, (at - last) / 1000); last = at; if (!play || !seen) return; t = Math.min(c.time, t + dt * c.time / 32); if (t >= c.time) play = false; draw(); };
  let seen = true; const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }), size = new ResizeObserver(fit); eye.observe(cv); size.observe(cv); frame = requestAnimationFrame(loop);
  btn.onclick = () => { if (t >= c.time) { t = 0; play = true; } else play = !play; draw(); }; bar.oninput = () => { play = false; t = bar.value / 1000 * c.time; draw(); };
  stop = () => { cancelAnimationFrame(frame); eye.disconnect(); size.disconnect(); };
}

// --- G-code em 3D: a CNC cortando. Sem 3D no aparelho, fica o desenho de cima ------------------------
let cnc, bench;
async function mill(k) {
  let Cnc, revive; try { [{ Cnc }, { revive }] = await Promise.all([import('./cnc.js'), import('./solera3d.js')]); } catch { return machine(k); }
  if (!await files() || now.tab !== 'corte' || now.item !== k) return; const c = data.cuts[k];
  bench ??= Object.assign(document.createElement('div'), { className: 'mill', innerHTML: `<div><canvas tabindex="0" aria-label="${say('CNC cortando a chapa em 3D. Arraste para girar.')}"></canvas></div><div class="run"><button></button><input type="range" min="0" max="1000" value="0" aria-label="${say('Momento do corte')}"><p></p></div>` }); show.replaceChildren(bench);
  try { if (!cnc) { cnc = new Cnc($('canvas', bench)); revive(cnc.viewer, () => { cnc = null; }, () => { bench = null; if (now.tab === 'corte' && now.item < 2) open(now.item); }); } } catch { cnc = bench = null; return machine(k); }
  const it = cnc, btn = $('button', bench), bar = $('input', bench), note = $('p', bench), first = c.ops.findIndex((o) => /^(Contorno|Concavidade)/.test(o[1])), a = c.ops[first]?.[0] ?? 0, b = c.ops[first + 1]?.[0] ?? c.time;
  const tell = () => { const t = it.time, end = t >= it.prog.duration - 0.01; bar.value = t / it.prog.duration * 1000; btn.textContent = say(it.playing ? 'Pausar' : end ? 'Ver de novo' : 'Continuar'); note.textContent = end ? say('Pronto: {0} de corte', clock(c.time)) : say('{0} de {1} · {2}', clock(t), clock(c.time), c.ops.findLast((o) => o[0] <= t)?.[lang === 'en' ? 2 : 1] ?? ''); };
  const views = [['De perto', true], ['Máquina inteira', false]].map(([n, near]) => { const v = Object.assign(document.createElement('button'), { textContent: say(n), onclick: () => { it.look(near); mark(); } }); v.near = near; return v; }), mark = () => views.forEach((v) => v.setAttribute('aria-pressed', v.near === it.near));
  stop = () => it.rest(); bench.classList.add('wait'); if (!await it.load(c, a + (b - a) * 0.3, tell)) return; bench.classList.remove('wait'); tools.replaceChildren(...views); mark(); tell(); btn.onclick = () => it.play(!it.playing); bar.oninput = () => it.seek(bar.value / 1000 * it.prog.duration); if (!calm) it.play(true); window.cnc = it;
}

// --- DXF: camadas que ligam e desligam ----------------------------------------------------------
const LAYER = (n) => ({ CHAPA: [say('Chapa'), '#8f8b84'], CONTORNO_PASSANTE: [say('Contorno, atravessa'), '#14232f'], RECORTE_PASSANTE: [say('Recorte, atravessa'), '#1f62c4'], FURO_PASSANTE: [say('Furo, atravessa'), '#c23b22'], CONCAVIDADE: [say('Curva da base, a cada {0} mm', number(0.5)), '#1c7a56'] })[n]
  ?? (/^REBAIXO/.test(n) ? [say('Rebaixo de {0} mm', number(+n.split('_')[1])), '#b3701a'] : /^POR_TRAS/.test(n) ? [say('Furo por trás, {0} mm', n.split('_').at(-1)), '#8142a8'] : /^FURO/.test(n) ? [say('Furo de {0} mm', n.split('_')[1]), '#8142a8'] : [n, '#14232f']);
async function drawing(k) {
  if (!await files() || now.tab !== 'corte' || now.item !== k + 2) return; const d = data.dxf[k];
  show.innerHTML = `<div class="dxf"><svg viewBox="-12 -12 1224 774" role="img" aria-label="${say('Desenho das peças na chapa')}">${d.layers.map(([n, p], i) => `<path data-l="${i}" d="${p}" stroke="${LAYER(n)[1]}"/>`).join('')}</svg><ul>${d.layers.map(([n], i) => `<li><label><input type="checkbox" data-l="${i}" checked><i style="background:${LAYER(n)[1]}"></i>${LAYER(n)[0]}</label></li>`).join('')}</ul></div>`;
  for (const c of $$('input', show)) c.onchange = () => { $(`path[data-l="${c.dataset.l}"]`, show).style.display = c.checked ? '' : 'none'; };
}

// --- Peças em 3D --------------------------------------------------------------------------------
let canvas;
async function piece(src) {
  const id = now.item, m = current(), { solera } = await import('./main.js'), { load, Viewer, revive } = await solera, scene3d = await load(m); if (now.tab !== 'modelos' || now.item !== id || m !== current()) return;
  canvas ??= Object.assign(document.createElement('div'), { className: 'piece', innerHTML: `<canvas tabindex="0" aria-label="${say('Peça em 3D. Arraste para girar.')}"></canvas>` }); show.replaceChildren(canvas);
  if (!viewer) { viewer = new Viewer($('canvas', canvas), { background: '#f4f6f6', edge: '#dde2e2', shadow: [0.3, 0.1], accent: '#f15a30', padding: () => [24, 20, 24, 20] }); revive(viewer, () => { viewer = null; }, () => { canvas = null; if (now.tab === 'modelos') open(now.item); }); } window.pecas = viewer;
  const [all, shapes] = scene3d, i = all.parts.findIndex((p) => p.src === src), whole = src === null, off = { joints: [], actions: [], steps: [] };
  viewer.load(whole ? { ...all, ...off } : { ...all, ...off, parts: [all.parts[i]] }, whole ? shapes.map((g) => g.clone()) : [shapes[i].clone()]);
  viewer.dir = whole ? [-0.7, -1, 0.6] : [-0.62, -1, 0.9]; viewer.refit = whole ? () => viewer.fitApart(0.4) : null; viewer.fit(viewer.dir, 0); if (whole) { viewer.refit(); viewer.play([{ seconds: 1.4, explode: 0.4 }]); }
}

// --- O que há em cada aba -----------------------------------------------------------------------
const TITLES = ['Capa', 'Dados gerais', 'Lista de peças', 'Vista explodida', 'Material', 'Corte do molde e do portão', 'Corte da base e dos pés', 'Montagem dos pés', 'Montagem da base', 'Molde, camada 1', 'Molde, camada 2', 'Molde, camada 3', 'Cavilhas', 'Pinos de aço', 'Portão', 'Tramela', 'Funcionamento', 'Autoria e licença'].map((t) => say(t));
const PIECES = [[null, 'Todas as peças', 'tudo'], ['base', 'Base'], ['camada1_esquerda', 'Molde 1, esquerda'], ['camada1_direita', 'Molde 1, direita'], ['camada2_esquerda', 'Molde 2, esquerda'], ['camada2_direita', 'Molde 2, direita'], ['camada3_esquerda', 'Molde 3, esquerda'], ['camada3_direita', 'Molde 3, direita'], ['portao_haste', 'Portão, haste'], ['portao1', 'Portão, camada 1'], ['portao2', 'Portão, camada 2'], ['portao3', 'Portão, camada 3'], ['pe_comprido_esq', 'Pé comprido'], ['pe_frente', 'Pé, travessa larga'], ['pe_meio', 'Pé, travessa estreita'], ['pe_espinha', 'Pé, espinha'], ['pe_braco', 'Pé, travessa do braço'], ['cavilhas_molde', 'Cavilha do molde'], ['cavilhas_portao', 'Cavilha do portão'], ['pinos', 'Pino de aço'], ['tramela', 'Tramela'], ['parafuso', 'Parafuso']].map(([src, t, thumb]) => { const n = /(?:Molde|camada) (\d)/.exec(t)?.[1]; return [src, say(n ? t.replace(n, '{0}') : t, n), thumb]; });
const SAMPLE = new Set([1, 2, 4, 8, 17]), TILES = lang === 'en' ? { name: 'Letter', w: 714, h: 924 } : { name: 'A4', w: 694, h: 982 }, PAGE = lang === 'en' ? [850, 1100] : [827, 1169], mine = (f) => at(`img/${lang}/${current().id}/${f}`), count = () => current().tiles[lang === 'en' ? 1 : 0];
const paper = (src, title, words, w, h, big) => ({ thumb: `${mine(src)}-m.webp`, title, say: words, open: () => sheet(`${mine(src)}.webp`, w, h, title, big) });
/** Folha que existe no pacote mas não na página: sai em branco. */
const blank = (title, words, [w, h], many) => ({ title, say: words, blank: true, open: () => { show.innerHTML = `<div class="sheet none"><div style="aspect-ratio:${w}/${h}"><b>${say('Não disponível na amostra')}</b><p>${say(many ? 'Estas folhas vêm no pacote completo.' : 'Esta folha vem no pacote completo.')}</p></div></div>`; } });
const big = say('planta-1-1-folha-grande.pdf'), tiled = say('planta-1-1-a4.pdf'), tile = say('{0}. A mesma planta em folhas {1}, com marcas para emendar.', tiled, TILES.name);
const nc = (k) => { const { id } = current(); return id === 'torres' ? `solera-elevador-${k}.nc` : `${id}-${lang === 'en' && k === 'molde' ? 'mold' : k}.nc`; };
const TABS = {
  planta: () => [
    { thumb: mine('mesa-m.webp'), title: say('Em escala'), say: say('A planta tem o tamanho da peça: é só cortar na linha.'), cover: true, open: () => sheet(mine('mesa.webp'), 2400, 1250, say('Planta em tamanho real com uma peça de MDF em cima do próprio contorno'), 0, true) },
    paper('a0', say('Folha A0'), say('{0}. Todas as peças numa folha, para imprimir em gráfica.', big), 1900, 2686, 1900),
    paper('folha-00', say('Mapa'), say('{0}. O mapa mostra onde vai cada folha.', tiled), TILES.w, TILES.h, 1000),
    ...[1, 2, 3].map((i) => paper(`folha-${pad(i)}`, say('Folha {0} de {1}', i, count()), tile, TILES.w, TILES.h, 1000)),
    ...[4, 5, 6].map((i) => blank(say('Folha {0} de {1}', i, count()), tile, [TILES.w, TILES.h])), blank(say('Folhas {0} a {1}', 7, count()), tile, [TILES.w, TILES.h], true),
  ],
  manual: () => TITLES.map((t, i) => { const words = say(version === 'cor' ? 'Folha {0} de 18, versão em cores.' : 'Folha {0} de 18, versão em desenho técnico.', i + 1); return SAMPLE.has(i + 1) ? paper(`${version}-${pad(i + 1)}`, t, words, ...PAGE, 1250) : blank(t, words, PAGE); }),
  corte: () => [['G-code, chapa {0}', '{0}. Molde e portão.', nc('molde')], ['G-code, chapa {0}', '{0}. Base e pés.', nc('base')], ['DXF, chapa {0}', '{0}. Cada operação numa camada.', 'molde-e-portao-1200x750x19.5mm.dxf'], ['DXF, chapa {0}', '{0}. Cada operação numa camada.', 'base-e-pes-1200x750x19.5mm.dxf']]
    .map(([t, words, file], i) => ({ thumb: at(`img/chapa-${i % 2 + 1}-${current().id}-m.webp`), cover: true, title: say(t, i % 2 + 1), say: say(words, say(file)), open: () => (i < 2 ? mill(i) : drawing(i - 2)) })),
  modelos: () => PIECES.map(([src, title, thumb]) => ({ thumb: at(`img/p/x-${thumb ?? src}.webp`), plain: true, title, say: src ? say('{0}.stl. Arraste para girar.', src) : say('21 arquivos STL. Arraste para girar.'), open: () => piece(src) })),
};
let list = [];
function open(i) {
  stop(); stop = () => {}; now.item = i; const it = list[i]; tools.replaceChildren();
  if (now.tab === 'manual') for (const [k, n] of [['cor', say('Em cores')], ['tec', say('Desenho técnico')]]) { const b = Object.assign(document.createElement('button'), { textContent: n, onclick: () => { version = k; fill(now.item); } }); b.setAttribute('aria-pressed', version === k); tools.append(b); }
  show.replaceChildren(); it.open(); text.replaceChildren(Object.assign(document.createElement('b'), { textContent: it.title }), ` ${it.say}`);
  $$('button', strip).forEach((b, n) => b.setAttribute('aria-pressed', n === i)); const b = strip.children[i]; strip.scrollTo({ left: b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' });
  $('#antes').disabled = i === 0; $('#depois').disabled = i === list.length - 1;
}
function fill(item = 0) {
  list = TABS[now.tab](); strip.innerHTML = list.map((it) => `<li><button aria-pressed="false"><span class="${it.plain ? 'plain' : it.cover ? 'cover' : ''}${it.blank ? 'none' : ''}">${it.blank ? '<i></i>' : `<img src="${it.thumb}" alt="" loading="lazy">`}</span>${it.title}</button></li>`).join(''); $$('button', strip).forEach((b, n) => { b.onclick = () => open(n); }); open(item);
}
const tabs = $$('#partes [role=tab]');
tabs.forEach((t, i) => {
  t.onclick = () => { now = { tab: t.dataset.tab, item: 0 }; for (const o of tabs) { o.setAttribute('aria-selected', o === t); o.tabIndex = o === t ? 0 : -1; } stage.setAttribute('aria-labelledby', t.id); fill(); };
  t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); const n = tabs[(i + d + tabs.length) % tabs.length]; n.click(); n.focus(); } };
});
$('#antes').onclick = () => open(now.item - 1); $('#depois').onclick = () => open(now.item + 1); fill();
let first = true; follow((m) => { // capas das abas e o conteúdo aberto passam a ser do modelo escolhido
  $('#t-planta img').src = mine('mesa-m.webp'); $('#t-manual img').src = mine('cor-04.webp'); $('#t-corte img').src = at(`img/chapa-2-${m.id}.webp`); if (!first) fill(now.item); first = false;
});
