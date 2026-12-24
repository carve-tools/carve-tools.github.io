// Campos do cartão: formata, reconhece a bandeira e valida. Nada é guardado nem enviado.
import { number as readNumber } from './lib/card-validator.js';
import { at, lang, say } from './idioma.js';
const $ = (q) => document.querySelector(q), digits = (t) => t.replace(/\D/g, '');
const LOGO = { visa: 'visa', mastercard: 'mastercard', 'american-express': 'amex', discover: 'discover', 'diners-club': 'diners', jcb: 'jcb', unionpay: 'unionpay', elo: 'elo', hipercard: 'hipercard', maestro: 'maestro' };
const num = $('#c-num'), exp = $('#c-val'), cod = $('#c-cod'), who = $('#c-dono'), land = $('#c-pais'), zip = $('#c-cep'), logo = $('#c-logo');
/** Bandeira do número digitado, ou null enquanto não dá para saber. */
const brand = () => readNumber(digits(num.value)).card;

/** Reescreve o campo e deixa o cursor depois do mesmo dígito. */
function format(e, make) {
  const before = digits(e.value.slice(0, e.selectionStart)).length, atEnd = e.selectionStart === e.value.length, next = make(digits(e.value));
  if (next === e.value) return; e.value = next; if (atEnd) return;
  let i = 0; for (let n = 0; i < next.length && n < before; i++) if (/\d/.test(next[i])) n++; e.setSelectionRange(i, i);
}
num.addEventListener('input', () => {
  const card = brand(), gaps = card?.gaps ?? [4, 8, 12, 16], max = Math.max(...(card?.lengths ?? [19]));
  format(num, (d) => [...d.slice(0, max)].map((c, i) => (gaps.includes(i) ? ' ' : '') + c).join(''));
  const id = card && LOGO[card.type]; logo.hidden = !id; if (id) { logo.src = at(`img/bandeiras/${id}.svg`); logo.alt = card.niceType; }
  const size = card?.code.size ?? 4; cod.maxLength = size; if (card && cod.value.length > size) cod.value = cod.value.slice(0, size);
  cod.placeholder = size === 4 && card ? '1234' : '123'; $('#c-cod-d').textContent = say(card?.type === 'american-express' ? '4 números na frente do cartão' : '3 números no verso do cartão');
});
exp.addEventListener('input', (ev) => {
  const back = ev.inputType?.startsWith('delete'), slash = /^\d\s*\/$/.test(exp.value);
  format(exp, (d) => {
    if (/^[2-9]/.test(d) || slash) d = `0${d}`;
    if (d.length === 6 && d.slice(2, 4) === '20') d = d.slice(0, 2) + d.slice(4); // 12/2034, do preenchimento automático
    d = d.slice(0, 4); return d.length > 2 || (d.length === 2 && !back) ? `${d.slice(0, 2)} / ${d.slice(2)}` : d;
  });
});
cod.addEventListener('input', () => format(cod, (d) => d.slice(0, brand()?.code.size ?? 4)));

const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
const names = new Intl.DisplayNames(lang, { type: 'region' }), home = navigator.languages.map((l) => l.split('-')[1]).find((c) => CODES.includes(c)) ?? (lang === 'en' ? 'CA' : 'BR');
land.append(...CODES.map((c) => [names.of(c), c]).sort((a, b) => a[0].localeCompare(b[0], lang)).map(([n, c]) => new Option(n, c, c === home, c === home)));
const ZIP = { BR: ['CEP', /^\d{5}-?\d{3}$/, '01310-100', (t) => digits(t).replace(/(\d{5})(\d{3})/, '$1-$2')], US: ['ZIP code', /^\d{5}(-?\d{4})?$/, '10001', (t) => digits(t).replace(/(\d{5})(\d{4})/, '$1-$2')], CA: ['Código postal', /^[ABCEGHJ-NPRSTVXY]\d[A-Z][ -]?\d[A-Z]\d$/i, 'M5V 2T6', (t) => t.toUpperCase().replace(/[ -]/g, '').replace(/(.{3})/, '$1 ')] };
const zone = () => { const z = ZIP[land.value]; $('label[for=c-cep]').textContent = z ? say(z[0]) : say('Código postal (se houver)'); zip.placeholder = z?.[2] ?? ''; zip.inputMode = z && land.value !== 'CA' ? 'numeric' : 'text'; };
land.addEventListener('change', zone); zone();
zip.addEventListener('change', () => { const z = ZIP[land.value]; zip.value = z?.[1].test(zip.value.trim()) ? z[3](zip.value) : zip.value.trim(); });

/** Regras de cada campo: devolvem a mensagem de erro, ou '' quando está certo. */
export const CARD = {
  'c-num': () => { const d = digits(num.value), r = readNumber(d); if (!d) return 'Escreva o número do cartão.'; if (r.isValid) return LOGO[r.card.type] ? '' : 'Não aceitamos cartões desta bandeira.'; return r.isPotentiallyValid && !(r.card?.lengths ?? [16]).includes(d.length) ? 'O número do cartão está incompleto.' : 'Este número de cartão não é válido.'; },
  'c-val': () => { const d = digits(exp.value), m = +d.slice(0, 2), y = 2000 + +d.slice(2), now = new Date(); if (!d) return 'Escreva a validade.'; if (d.length >= 2 && (m < 1 || m > 12)) return 'O mês vai de 01 a 12.'; if (d.length < 4) return 'A validade está incompleta.'; if (y * 12 + m < now.getFullYear() * 12 + now.getMonth() + 1) return 'Este cartão está vencido.'; return y > now.getFullYear() + 20 ? 'Confira o ano da validade.' : ''; },
  'c-cod': () => { const n = cod.value.length, size = brand()?.code.size; return !n ? 'Escreva o código de segurança.' : (size ? n === size : n >= 3) ? '' : 'O código está incompleto.'; },
  'c-dono': () => (!who.value.trim() ? 'Escreva o nome como está no cartão.' : /\d{4}/.test(who.value) ? 'Aqui vai o nome, não o número do cartão.' : ''),
  'c-cep': () => { const z = ZIP[land.value], t = zip.value.trim(); return !z || z[1].test(t) ? '' : t ? 'Confira o código: ele não é deste país.' : 'Escreva o código postal.'; },
};
/** O que pode aparecer no recibo: bandeira e os 4 últimos dígitos. */
export const receipt = () => ({ name: brand().niceType, last: digits(num.value).slice(-4) });
/** Simula a resposta do banco. 4000 0000 0000 0002 é recusado. */
export const charge = () => new Promise((r) => setTimeout(() => r(digits(num.value) !== '4000000000000002'), 1600));
/** Depois de recusado, o código precisa ser digitado de novo; depois de pago, some tudo. */
export const wipe = (all) => { for (const e of all ? [num, exp, cod, who, zip] : [cod]) e.value = ''; if (all) logo.hidden = true; };
