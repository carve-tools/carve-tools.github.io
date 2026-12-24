// Página de pagamento. Demonstração: a cobrança é simulada e nada sai do navegador.
import { clear, items, lines, sum, total, watch } from './carrinho.js';
import { MODELS } from './modelo.js';
import { at, money, say } from './idioma.js';
import { CARD, charge, receipt, wipe } from './cartao.js';
const $ = (q) => document.querySelector(q), show = (id) => { for (const x of ['pagar', 'vazio', 'pronto']) $(`#${x}`).hidden = x !== id; }, form = $('#compra'), button = $('#c-pagar');
const link = $('.lang'); link.onclick = () => { localStorage.setItem('idioma', link.dataset.lang); };
let busy = false;

const how = () => $('[name=como]:checked').value;
const RULES = { 'c-mail': (e) => (!e.value.trim() ? 'Escreva o seu e-mail.' : e.validity.valid ? '' : 'Confira o e-mail: falta alguma parte.'), 'c-nome': (e) => (e.value.trim() ? '' : 'Escreva o seu nome.'), ...CARD, 'c-dig': (e) => (e.checked ? '' : 'Confirme que você entendeu que vai receber arquivos.'), 'c-ok': (e) => (e.checked ? '' : 'Aceite a licença para continuar.') };
const check = (id) => { const e = $(`#${id}`), bad = RULES[id](e); $(`#${id}-e`).textContent = bad && say(bad); e.setAttribute('aria-invalid', !!bad); return !bad; };
// Reclama ao sair de um campo preenchido, ou ao tentar pagar; depois acompanha a digitação até ficar certo.
const seen = new Set(); let tried = false;
for (const id of Object.keys(RULES)) {
  const e = $(`#${id}`); e.addEventListener('input', () => { if (tried || seen.has(id)) check(id); if (id === 'c-num' && $('#c-cod').value && (tried || seen.has('c-cod'))) check('c-cod'); });
  if (e.type !== 'checkbox') e.addEventListener('change', () => { if (e.value.trim()) { seen.add(id); check(id); } });
}
$('#c-pais').addEventListener('change', () => { if (tried || $('#c-cep').value) check('c-cep'); });
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>', GPAY = $('.gpay').outerHTML;
const label = () => { const g = how() === 'google'; button.classList.toggle('google', g); button.innerHTML = busy ? `<i class="spin"></i>${say('Processando o pagamento')}` : g ? `${say('Pagar com')} ${GPAY}` : `${LOCK}${say('Pagar {0}', total())}`; if (g && !busy) button.setAttribute('aria-label', say('Pagar com Google Pay')); else button.removeAttribute('aria-label'); };
const pick = () => { $('#cartao').hidden = how() !== 'cartao'; $('#google').hidden = how() !== 'google'; $('#recusado').hidden = true; label(); };
for (const r of document.querySelectorAll('[name=como]')) r.onchange = pick;

/** O pedido concluído fica só nesta aba, para resistir a recarregar e trocar de idioma. */
const saved = () => { try { const o = JSON.parse(sessionStorage.getItem('pedido')); return o && o.id === new URLSearchParams(location.search).get('pedido') ? o : null; } catch { return null; } };
function done(o) {
  show('pronto'); link.search = `?pedido=${o.id}`; document.title = `${say('Compra concluída')} | Solera`;
  $('#p-texto').textContent = say('Pedido {0}, total de {1}. Os arquivos vão para {2}.', o.id, money(o.total), o.mail);
  $('#p-pago').textContent = o.card ? say('Pago com {0} final {1}.', o.card.name, o.card.last) : say('Pago com Google Pay.');
  $('#p-itens').innerHTML = MODELS.filter((m) => o.models.includes(m.id)).map((m) => `<li><img src="${at(`img/s-${m.id}.webp`)}" width="240" height="272" alt=""><p><b>${m.name}</b><small>${say('Planta em tamanho real, manual, arquivos de corte e modelos 3D')}</small></p></li>`).join('');
}
form.onsubmit = async (e) => {
  e.preventDefault(); if (busy) return; tried = true; const bad = Object.keys(RULES).filter((id) => (how() === 'cartao' || !(id in CARD)) && !check(id)); if (bad.length) { $(`#${bad[0]}`).focus(); return; }
  const byCard = how() === 'cartao'; $('#recusado').hidden = true; busy = button.disabled = form.inert = true; label(); const paid = await charge() || !byCard;
  const list = items(); busy = button.disabled = form.inert = false; label();
  if (!paid) { wipe(); $('#recusado').hidden = false; $('#recusado').focus(); return; }
  if (!list.length) { draw(); return; } // esvaziado em outra aba
  const o = { id: String(Date.now()).slice(-6), models: list.map((m) => m.id), total: list.reduce((s, m) => s + m.value, 0), mail: $('#c-mail').value.trim(), card: byCard && receipt() }; wipe(true);
  sessionStorage.setItem('pedido', JSON.stringify(o)); history.replaceState(null, '', `?pedido=${o.id}`); clear(); $('#pronto h1').focus({ preventScroll: true }); scrollTo(0, 0);
};
function draw() {
  const o = saved(); if (o) return done(o);
  if (!items().length) return show('vazio');
  show('pagar'); $('#resumo').innerHTML = lines() + sum(); label();
}
pick(); watch(draw);
