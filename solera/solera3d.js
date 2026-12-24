// A solera em 3D: cada modelo tem as suas próprias malhas, carregadas quando ele é escolhido.
import { at } from './idioma.js';
import { Viewer, THREE, mesh } from './viewer/viewer.js';
const got = new Map(), get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r; };
/** Cena e malhas de um modelo: cópias novas a cada chamada. */
export async function loadSolera({ id, name }, base = at('viewer/')) {
  if (!got.has(id)) got.set(id, Promise.all([get(`${base}${id}.json`).then((r) => r.json()), get(`${base}${id}.bin`).then((r) => r.arrayBuffer())]).catch((e) => { got.delete(id); throw e; }));
  const [data, bin] = await got.get(id);
  return [{ ...data, name, units: 'mm' }, data.parts.map((p) => { const [vo, vn, io, n] = data.meshes[p.mesh]; return mesh(Float32Array.from(new Int16Array(bin, vo, vn * 3), (v) => v / 10), new Uint32Array(new Uint16Array(bin, io, n))); })];
}
export { Viewer };
