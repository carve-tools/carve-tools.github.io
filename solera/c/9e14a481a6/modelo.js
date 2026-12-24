// O modelo escolhido vale para a página inteira e fica no endereço: ?modelo=om
import { MODELS as RAW, OPEN } from './modelos.js';
import { money, say, size } from './idioma.js';
export { OPEN };
export const MODELS = RAW.map((r) => (OPEN ? r : { ...r, price: undefined })).map((m) => ({ ...m, name: say(m.name), kind: say(m.kind), size: size(m.body[3], m.body[0]), value: m.price ?? 0, price: m.price && money(m.price), was: m.price && m.full > m.price ? `<s>${money(m.full)}</s> ` : '' }));
let now = MODELS.find((m) => m.id === new URLSearchParams(location.search).get('modelo')) ?? MODELS[0]; const heard = [];
export const current = () => now;
/** Chama `fn` agora e a cada troca. */
export const follow = (fn) => { heard.push(fn); fn(now); };
export function choose(id) {
  const m = MODELS.find((x) => x.id === id); if (!m || m === now) return; now = m;
  const u = new URL(location.href); if (m === MODELS[0]) u.searchParams.delete('modelo'); else u.searchParams.set('modelo', id); history.replaceState(null, '', u); for (const fn of heard) fn(m);
}
