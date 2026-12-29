// Satélites: lê as órbitas publicadas pelo CelesTrak e calcula no browser onde está cada um (modelo SGP4).
import {
  degreesToRadians, ecfToLookAngles, eciToEcf, eciToGeodetic, gstime, jday, json2satrec, propagate, sunPos,
  type EciVec3, type SatRec,
} from 'satellite.js';
import { pedir, type Ponto } from './_util';

export interface Satelite { id: string; nome: string; grupo: string; ano: string; rec: SatRec; minutos: number }
export interface Visto { alt: number; az: number; km: number; altitude: number; kms: number; sol: boolean; lat: number; lon: number }

export async function carregar(fonte: string, grupo: string): Promise<Satelite[]> {
  const linhas = (await (await pedir(`sat-${fonte}`)).text()).trim().split(/\r?\n/);
  const campos = linhas[0].split(',');
  if (!campos.includes('MEAN_MOTION')) throw new Error('formato inesperado');
  return linhas.slice(1).flatMap((l) => {
    const v = l.split(','), o = Object.fromEntries(campos.map((c, i) => [c, v[i]]));
    try {
      const rec = json2satrec(o as unknown as Parameters<typeof json2satrec>[0]);
      if (rec.error) return [];
      return [{ id: o.NORAD_CAT_ID, nome: o.OBJECT_NAME.trim().replace(/ +/g, ' '), grupo, ano: (o.OBJECT_ID ?? '').slice(0, 4), rec, minutos: 1440 / Number(o.MEAN_MOTION) }];
    } catch { return []; }
  });
}

/** O que é igual para todos os satélites num dado instante. */
export function instante(ms: number) {
  const d = new Date(ms), [x, y, z] = sunPos(jday(d)).rsun as unknown as number[], n = Math.hypot(x, y, z);
  return { d, gmst: gstime(d), sol: { x: x / n, y: y / n, z: z / n } };      // sol: direção, com comprimento 1
}
type Instante = ReturnType<typeof instante>;
export const observador = (p: Ponto) => ({ latitude: degreesToRadians(p.lat), longitude: degreesToRadians(p.lon), height: 0.05 });
type Observador = ReturnType<typeof observador>;

const G = 180 / Math.PI;
/** Altura do sol, em graus, para o observador. */
export function alturaSol(t: Instante, o: Observador) {
  const s = eciToEcf(t.sol, t.gmst), c = Math.cos(o.latitude);
  return Math.asin((s.x * c * Math.cos(o.longitude) + s.y * c * Math.sin(o.longitude) + s.z * Math.sin(o.latitude))) * G;
}
const posicao = (s: Satelite, t: Instante) => {
  const p = propagate(s.rec, t.d);
  return p && p.position && typeof p.position !== 'boolean' && isFinite(p.position.x) ? p : null;
};
/** Altura (alt) e direção (az) no céu do observador, em graus. */
export function olhar(s: Satelite, t: Instante, o: Observador): { alt: number; az: number; km: number; eci: EciVec3<number>; v: EciVec3<number> } | null {
  const p = posicao(s, t);
  if (!p) return null;
  const a = ecfToLookAngles(o, eciToEcf(p.position, t.gmst));
  return { alt: a.elevation * G, az: (a.azimuth * G + 360) % 360, km: a.rangeSat, eci: p.position, v: p.velocity };
}
export function detalhe(s: Satelite, t: Instante, o: Observador): Visto | null {
  const a = olhar(s, t, o);
  if (!a) return null;
  const g = eciToGeodetic(a.eci, t.gmst);
  return {
    alt: a.alt, az: a.az, km: a.km, altitude: g.height, kms: Math.hypot(a.v.x, a.v.y, a.v.z),
    sol: iluminado(a.eci, t), lat: g.latitude * G, lon: ((g.longitude * G + 540) % 360) - 180,
  };
}
/** Falso quando está na sombra da Terra (tomada como um cilindro: a penumbra só muda isto uns segundos). */
export function iluminado(p: EciVec3<number>, t: Instante) {
  const frente = p.x * t.sol.x + p.y * t.sol.y + p.z * t.sol.z;
  return frente > 0 || p.x ** 2 + p.y ** 2 + p.z ** 2 - frente ** 2 > 6378 ** 2;
}

export interface Passagem { inicio: number; fim: number; topo: number; alt: number; azInicio: number; azFim: number; /** instantes entre os quais se vê a olho nu */ ver: [number, number] | null }
/** Passagens acima de `minimo` graus. Visível: satélite ao sol, céu escuro e pelo menos 10° de altura. */
export function passagens(s: Satelite, p: Ponto, de: number, horas: number, minimo = 10, max = Infinity): Passagem[] {
  const o = observador(p), r: Passagem[] = [], PASSO = 20_000;
  let a: Passagem | null = null;
  for (let ms = de; ms < de + horas * 3.6e6; ms += PASSO) {
    const t = instante(ms), v = olhar(s, t, o);
    if (v && v.alt >= minimo) {
      a ??= { inicio: ms, fim: ms, topo: ms, alt: -1, azInicio: v.az, azFim: v.az, ver: null };
      a.fim = ms; a.azFim = v.az;
      if (v.alt > a.alt) { a.alt = v.alt; a.topo = ms; }
      if (v.alt >= 10 && alturaSol(t, o) < -6 && iluminado(v.eci, t)) a.ver = [a.ver?.[0] ?? ms, ms];
    } else if (a) {
      r.push(a); a = null;
      if (r.length >= max) return r;
    }
  }
  if (a) r.push(a);
  return r;
}

/** A Estação Espacial Internacional, para o radar, o mapa e as passagens. */
let pedidoEstacoes: Promise<Satelite[]> | undefined;
export const estacoes = () => (pedidoEstacoes ??= carregar('stations', 'estacoes'));
export const iss = async () => (await estacoes()).find((s) => s.id === '25544') ?? null;
