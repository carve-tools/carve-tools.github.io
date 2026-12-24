// Carrinho guardado neste navegador: no máximo um de cada modelo, só os que estão à venda.
import { MODELS } from './modelo.js';
import { at, money, say } from './idioma.js';
const KEY = 'carrinho', heard = [];
const read = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch { return []; } };
export const items = () => { const ids = new Set(read()); return MODELS.filter((m) => m.price && ids.has(m.id)); };
export const has = (id) => items().some((m) => m.id === id);
export const total = () => money(items().reduce((s, m) => s + m.value, 0));
const tell = () => { for (const fn of heard) fn(); };
const save = (ids) => { localStorage.setItem(KEY, JSON.stringify([...new Set(ids)])); tell(); };
export const add = (id) => save([...items().map((m) => m.id), id]);
export const remove = (id) => save(items().map((m) => m.id).filter((x) => x !== id));
export const clear = () => save([]);
/** Chama `fn` agora e quando o carrinho mudar, aqui ou em outra aba. */
export const watch = (fn) => { heard.push(fn); fn(); };
addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) tell(); });
/** As linhas do carrinho, iguais na gaveta e no pagamento. */
export const lines = () => `<ul class="lines">${items().map((m) => `<li><img src="${at(`img/m-${m.id}.webp`)}" width="900" height="1020" alt=""><div><p class="row"><b>${m.name}</b><strong>${m.was}${m.price}</strong></p><small>${m.kind}, ${m.size}</small><p class="row"><small>${say('Pacote digital')}</small><button class="text" data-remove="${m.id}" aria-label="${say('Remover {0}', m.name)}">${say('Remover')}</button></p></div></li>`).join('')}</ul>`;
export const sum = () => `<p class="sum"><span>${say('Total')}</span><strong>${total()}</strong></p>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-remove]'); if (b) remove(b.dataset.remove); });
