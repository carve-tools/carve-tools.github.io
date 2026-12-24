// Só entram aqui modelos com projeto pronto. price: preço em dólar; sem ele, o modelo aparece como "Em breve".
// full: preço cheio, riscado ao lado; tirar o campo encerra a promoção.
// Os preços são de exemplo. OM, L-00 e 00: só o perfil do corpo veio dos desenhos do Grellier (CC BY-NC-SA).
// Corpo em mm: comprimento, bojo de cima, cintura, bojo de baixo. tiles: folhas da planta em A4 e em carta.
// Cada id tem viewer/<id>, pacote/<id>.json, as fotos em img/ e as folhas em img/<idioma>/<id>/.
/** false = vitrine: sem preço, carrinho nem formulários. Quem troca é fonte/vitrine.mjs, na cópia que vai para o ar. */
export const OPEN = true;
export const MODELS = [
  { id: 'torres', name: 'Torres SE 114', kind: 'Clássico', body: [482, 271, 233, 356], tiles: [25, 26], price: 19.9, full: 24 },
  { id: 'om', name: 'OM / 000', kind: 'Folk', body: [492, 287, 237, 380], tiles: [26, 29], price: 19.9, full: 24 },
  { id: 'l00', name: 'Gibson L-00', kind: 'Folk', body: [490, 259, 212, 373], tiles: [26, 28], price: 19.9, full: 24 },
  { id: '00', name: 'Folk 00', kind: 'Folk', body: [479, 271, 222, 362], tiles: [26, 26], price: 19.9, full: 24 },
];
