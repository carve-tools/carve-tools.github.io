// Página de demonstração: nenhum formulário envia nada.
import { MODELS, OPEN, choose, current, follow } from './modelo.js';
import { add, has, items, lines, sum, watch } from './carrinho.js';
import { at, lang, say } from './idioma.js';
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];

// --- Escolha do modelo: um lugar só, e a página toda acompanha ---------------------------------
const strip = $('#modelos');
strip.innerHTML = [...Map.groupBy(MODELS, (m) => m.kind)].map(([kind, l]) => `<div style="--n:${l.length}"><h2>${kind}</h2><ul>${l.map((m) => `<li><button data-model="${m.id}"><img src="${at(`img/s-${m.id}.webp`)}" width="240" height="272" alt=""><b>${m.name}</b><small>${m.price || say('Em breve')}</small></button></li>`).join('')}</ul></div>`).join('') + (OPEN ? `<a href="#pedido">${say('Não achou o seu?')}</a>` : '');
for (const b of $$('button', strip)) b.onclick = () => choose(b.dataset.model);
const title = document.title;
follow((m) => {
  document.title = m === MODELS[0] ? title : say('Solera para violão {0}', m.name);
  for (const b of $$('button', strip)) b.setAttribute('aria-pressed', b.dataset.model === m.id);
  const li = $('[aria-pressed=true]', strip).parentElement; if (strip.scrollWidth > strip.clientWidth) strip.scrollTo({ left: li.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft - (strip.clientWidth - li.offsetWidth) / 2, behavior: 'smooth' });
  for (const e of $$('[data-name]')) e.textContent = m.name;
  for (const i of $$('[data-photo]')) i.src = at(`img/${i.dataset.photo}-${m.id}.webp`); $('#espera').alt = say('Solera para violão {0}', m.name);
  for (const e of $$('[data-ready]')) e.hidden = OPEN && !m.price;
  $('#nota').textContent = say(m.price || !OPEN ? 'Clique em cada parte para ver o que tem dentro.' : 'Este modelo ainda não está à venda.');
  const l = $('.lang'); l.search = location.search;
});

// --- Carrinho ----------------------------------------------------------------------------------
const bag = $('#carrinho'), PARTS = [[`${lang}/v-planta`, 'Planta'], [`${lang}/v-manual`, 'Manual'], ['v-corte', 'Corte'], ['p/x-tudo', 'Peças 3D']];
/** Modelos à venda que ainda não estão no carrinho. */
const others = (title) => { const l = MODELS.filter((m) => m.price && !has(m.id)); return l.length ? `<h3>${title}</h3><ul class="more">${l.map((m) => `<li><img src="${at(`img/s-${m.id}.webp`)}" width="240" height="272" alt=""><p><b>${m.name}</b><small>${m.kind}, ${m.price}</small></p><button data-add="${m.id}" aria-label="${say('Adicionar {0}', m.name)}">${say('Adicionar')}</button></li>`).join('')}</ul>` : ''; };
function offers() {
  const m = current(), mine = has(m.id);
  for (const o of $$('[data-offer]')) o.innerHTML = `<p><b>${m.name}</b><small>${m.kind}, ${m.size}</small></p>${!OPEN ? `<strong>${say('Em breve')}</strong>` : !m.price ? `<button class="btn" data-window="aviso">${say('Avise quando sair')}</button>` : `<strong>${m.was && `<em>${say('Promoção de lançamento')}</em>`}${m.was}${m.price}</strong><button class="btn" ${mine ? 'data-bag' : `data-add="${m.id}"`}>${say(mine ? 'Ver no carrinho' : 'Adicionar ao carrinho')}</button>`}`;
}
follow(offers);
if (OPEN) watch(() => {
  const l = items(); offers(); $('#conta').textContent = l.length; $('#conta').hidden = !l.length; $('.bag').setAttribute('aria-label', say(l.length === 1 ? 'Carrinho, 1 modelo' : 'Carrinho, {0} modelos', l.length));
  for (const b of $$('button', strip)) { const m = MODELS.find((x) => x.id === b.dataset.model); $('small', b).textContent = !m.price ? say('Em breve') : has(m.id) ? say('No carrinho') : m.price; }
  const inside = bag.contains(document.activeElement) && document.activeElement !== bag, n = l.length;
  $('#c-quantos').textContent = !n ? '' : n === 1 ? say('1 modelo') : say('{0} modelos', n);
  $('#c-corpo').innerHTML = n ? `${lines()}<h3>${say('Cada pacote traz')}</h3><ul class="kit">${PARTS.map(([f, t]) => `<li><span><img src="${at(`img/${f}.webp`)}" alt=""></span>${say(t)}</li>`).join('')}</ul>${others(say('Outros modelos à venda'))}` : `<div class="none-yet">${$('.bag svg').outerHTML}<p><b>${say('Seu carrinho está vazio')}</b>${say('Adicione um modelo para começar.')}</p></div>${others(say('Modelos à venda'))}`;
  $('#c-pe').hidden = !n; $('#c-pe').innerHTML = `<p class="digital"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2.8h8l4.5 4.5v13.9H6zM14 2.8v4.5h4.5M12.2 10.5v6.2M9.6 14.3l2.6 2.6 2.6-2.6"/></svg><span><b>${say('São arquivos, não a solera pronta.')}</b> ${say('Nada chega pelo correio.')}</span></p>${sum()}<a class="btn" href="checkout.html">${say('Finalizar compra')}</a>`;
  if (inside && !bag.contains(document.activeElement)) $('.x', bag).focus();
});
if (OPEN) document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]'); if (b) { const o = b.closest('[data-offer]'); add(b.dataset.add); if (o) { $('.btn', o).focus({ preventScroll: true }); bag.showModal(); } return; }
  if (e.target.closest('[data-bag]')) bag.showModal(); else if (e.target === bag || e.target.closest('#carrinho .x')) bag.close();
});

// --- Solera em 3D ------------------------------------------------------------------------------
const view = $('#vista'), said = $('.said'), VIEW = { rest: [-0.62, -1, 0.72], gate: [0.75, 0.95, -0.7], open: [-0.3, -0.85, 1.05], apart: [-0.7, -1, 0.6] }, APART = 0.4;
let viewer, load, want = {}, wide = false;
const small = () => innerWidth <= 820;
function padding() { const w = view.clientWidth; return small() || wide ? [wide ? 60 : 44, 10, small() ? 190 : 110, 10] : [70, w * 0.045, 96, $('.intro').offsetWidth + 14]; }
/** Valores finais de um estado: molde aberto, portão fora, peças separadas. */
const values = (s) => ({ pinos_cima: s.open ? 90 : 0, metade_esquerda: s.open ? 35 : 0, metade_direita: s.open ? 35 : 0, tramela: s.gate ? 90 : 0, portao: s.gate ? -58.5 : 0 });
function aim(s, seconds) {
  const { model } = viewer, now = { ...model.values }, e = model.explode; // mede como vai ficar, enquadra e volta
  Object.assign(model.values, values(s)); model.explode = s.apart ? APART : 0; model.place(); viewer.fit(VIEW[s.apart ? 'apart' : s.gate ? 'gate' : s.open ? 'open' : 'rest'], seconds); Object.assign(model.values, now); model.explode = e; model.place();
}
async function go(next) {
  want = next; viewer.stop(); viewer.whole(); said.textContent = ''; for (const b of $$('.acts button')) b.setAttribute('aria-pressed', !!next[b.dataset.do]);
  if (next.build) {
    Object.assign(viewer.model.values, viewer.home); viewer.model.explode = 0; aim({}, 0.8);
    const ok = await viewer.assemble(1.3, (s, i, n) => { said.textContent = say('Passo {0} de {1}: {2}', i + 1, n, say(s.title)); });
    if (ok && want === next) { want = {}; said.textContent = ''; $('[data-do=build]').setAttribute('aria-pressed', false); } return;
  }
  aim(next, 1.1); const v = values(next), { model } = viewer, at = model.values, steps = [];
  if (!next.apart && model.explode) steps.push({ seconds: 1, explode: 0 });
  if (!next.open && at.metade_esquerda) steps.push({ seconds: 1.1, set: { metade_esquerda: 0, metade_direita: 0 } }); if (!next.open && at.pinos_cima) steps.push({ seconds: 0.6, set: { pinos_cima: 0 } });
  if (!next.gate && at.portao) steps.push({ seconds: 0.9, set: { portao: 0 } }); if (!next.gate && at.tramela) steps.push({ seconds: 0.5, set: { tramela: 0 } });
  if (next.open) steps.push({ seconds: 0.7, set: { pinos_cima: v.pinos_cima } }, { seconds: 1.5, set: { metade_esquerda: 35, metade_direita: 35 } });
  if (next.gate) steps.push({ seconds: 0.6, set: { tramela: 90 } }, { seconds: 1.2, set: { portao: -58.5 } });
  if (next.apart) steps.push({ seconds: 1.5, explode: APART });
  await viewer.play(steps);
}
async function show(m) {
  if (!viewer) return; let s; try { s = await load(m); } catch (e) { console.warn('3D indisponível:', e.message); return; } if (m !== current() || !viewer) return; // trocou ou caiu enquanto carregava
  viewer.stop(); viewer.load(...s); want = {}; for (const b of $$('.acts button')) b.setAttribute('aria-pressed', false); said.textContent = m.price || !OPEN ? '' : say('Prévia. Este modelo ainda não está à venda.'); viewer.fit(viewer.dir ?? VIEW.rest, 0); }
for (const b of $$('.acts button')) b.onclick = () => viewer && go(want[b.dataset.do] ? {} : { [b.dataset.do]: true });
function setWide(on) { wide = on; view.classList.toggle('wide', on); document.body.classList.toggle('locked', on); $('#cheia').textContent = say(on ? 'Sair da tela cheia' : 'Tela cheia'); $('#cheia').setAttribute('aria-pressed', on); viewer?.free(on); }
$('#cheia').onclick = () => setWide(!wide); addEventListener('keydown', (e) => { if (e.key === 'Escape' && wide) setWide(false); });
export const solera = import('./solera3d.js').then(({ loadSolera, Viewer, revive }) => ({ Viewer, revive, load: loadSolera })); // também usada nas peças do pacote
(async () => {
  try {
    const { Viewer, revive, load: ready } = await solera; await ready(current()); load = ready;
    const start = async (canvas) => {
      viewer = new Viewer(canvas, { background: '#f4f6f6', edge: '#dde2e2', shadow: [0.34, 0.1], accent: '#f15a30', padding }); viewer.dir = VIEW.rest; viewer.free(wide); window.solera = viewer;
      revive(viewer, () => { viewer = null; view.classList.remove('on'); }, (c) => start(c).then(() => show(current())).then(() => view.classList.add('on')).catch((e) => console.warn('3D indisponível:', e.message))); // enquanto isso, fica a foto
    };
    await start($('#c3d')); follow(show); await load(current()); view.classList.add('on');
  } catch (e) { console.warn('3D indisponível:', e.message); $('.panel').hidden = $('#cheia').hidden = true; $('#c3d').remove(); } // fica a foto
})();

// --- Avisos e formulários ----------------------------------------------------------------------
for (const a of $$('[data-lang]')) a.onclick = () => { try { localStorage.setItem('idioma', a.dataset.lang); } catch {} };
const box = $('#janela'), mail = `<label for="j-mail">${say('E-mail')}</label><input id="j-mail" type="email" autocomplete="email" required>`, WINDOWS = {
  aviso: (m) => `<h2 id="j-titulo">${m.name}</h2><p>${say('Este modelo ainda não está à venda. Avisamos por e-mail quando sair.')}</p><form data-done="${say('Pronto. Avisamos quando sair.')}">${mail}<button class="btn">${say('Quero ser avisado')}</button></form>`,
};
if (OPEN) document.addEventListener('click', (e) => {
  const win = e.target.closest('[data-window]');
  if (win) { $('#j-corpo').innerHTML = WINDOWS[win.dataset.window](current()); box.showModal(); $('#j-mail').focus(); }
  if (e.target === box || e.target.closest('#janela .x')) box.close();
});
document.addEventListener('submit', (e) => { const f = e.target; e.preventDefault(); const p = document.createElement('p'), s = document.createElement('span'); p.className = 'done'; p.setAttribute('role', 'status'); p.textContent = f.dataset.done; s.textContent = say('Demonstração: nada foi enviado.'); p.append(s); if (f.id === 'pedido') { f.classList.add('done'); f.replaceChildren(p); } else f.replaceWith(p); });
