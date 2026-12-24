// Idioma da página: vem do <html lang>. O texto em português é a chave da tradução.
import { EN } from './en.js';
export const lang = document.documentElement.lang, book = lang === 'en' ? EN : {};
export const say = (text, ...v) => (book[text] ?? text).replace(/\{(\d)\}/g, (_, i) => v[i]);
export const number = (v, digits = 1) => v.toLocaleString(lang, { maximumFractionDigits: digits, useGrouping: false });
/** O projeto é vendido em dólar americano nos dois idiomas. */
export const money = (v) => v.toLocaleString(lang === 'en' ? 'en-CA' : lang, { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(v) ? 0 : 2 });
/** Medidas em mm; em inglês, com polegadas ao lado. */
export const size = (...mm) => { const t = `${mm.map((v) => number(v)).join(' × ')} mm`; return lang === 'en' ? `${t} (${mm.map((v) => number(v / 25.4)).join('\u00a0×\u00a0')}\u00a0in)` : t; };
/** Endereço de um arquivo do site, igual em / e em /en/. */
export const at = (path) => new URL('../../' + path, import.meta.url).href;
