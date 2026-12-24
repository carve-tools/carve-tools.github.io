// A solera em 3D: cada modelo tem as suas próprias malhas, carregadas quando ele é escolhido.
import { at } from './idioma.js';
import { Viewer, THREE, mesh } from './viewer/viewer.js';
const got = new Map(), get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r; };
/** Cena e malhas de um modelo: cópias novas a cada chamada. */
export async function loadSolera({ id, name }, base = at('viewer/')) {
  if (!got.has(id)) got.set(id, Promise.all([get(`${base}${id}.json?v=b5eef27002`).then((r) => r.json()), get(`${base}${id}.bin?v=b5eef27002`).then((r) => r.arrayBuffer())]).catch((e) => { got.delete(id); throw e; }));
  const [data, bin] = await got.get(id);
  return [{ ...data, name, units: 'mm' }, data.parts.map((p) => { const [vo, vn, io, n] = data.meshes[p.mesh]; return mesh(Float32Array.from(new Int16Array(bin, vo, vn * 3), (v) => v / 10), new Uint32Array(new Uint16Array(bin, io, n))); })];
}
/** O celular pode tirar a placa gráfica da página (ao dobrar, trocar de aplicativo ou faltar memória): refaz o 3D num canvas novo. */
export function revive(viewer, lost, again) {
  const old = viewer.stage.canvas;
  old.addEventListener('webglcontextlost', () => {
    viewer.stop(); viewer.stage.renderer.setAnimationLoop(null); viewer.scene = viewer.refit = null; viewer.stage.resize = () => {}; lost(); // o antigo não reage mais a nada
    const retry = () => { if (document.hidden) return document.addEventListener('visibilitychange', retry, { once: true }); const next = old.cloneNode(true); old.replaceWith(next); again(next); };
    setTimeout(retry, 600);
  }, { once: true });
}
export { Viewer };
