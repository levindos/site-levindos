// /api/avioes?lat=38.7&lon=-9.1&raio=100 (km). Corre no servidor (src/worker.ts).
// Redes de recetores ADS-B abertas, para uso pessoal e não comercial. Se uma falhar, tenta a seguinte.
const MN = 1.852;      // km numa milha náutica

const REDES: [string, (lat: string, lon: string, mn: number) => string][] = [
  ['adsb.fi', (lat, lon, mn) => `https://opendata.adsb.fi/api/v3/lat/${lat}/lon/${lon}/dist/${mn}`],
  ['adsb.lol', (lat, lon, mn) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${mn}`],
];

/** O que o radar usa de cada avião. */
export interface Aviao {
  hex: string; voo: string; matricula: string; tipo: string; descricao: string;
  lat: number; lon: number;
  pes: number | null;           // altitude em pés; 0 no solo
  solo: boolean;
  nos: number | null;           // velocidade em relação ao solo
  rumo: number | null;
  subida: number | null;        // pés por minuto
  squawk: string;
  idade: number;                // segundos desde a última posição
}
export interface RespostaAvioes { fonte: string; hora: number; avioes: Aviao[] }

const n = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : null);
const t = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

export function lerAviao(a: Record<string, unknown>): Aviao | null {
  const lat = n(a.lat), lon = n(a.lon);
  if (lat === null || lon === null) return null;
  const solo = a.alt_baro === 'ground';
  return {
    hex: t(a.hex), voo: t(a.flight), matricula: t(a.r), tipo: t(a.t), descricao: t(a.desc), lat, lon, solo,
    pes: solo ? 0 : n(a.alt_baro) ?? n(a.alt_geom), nos: n(a.gs), rumo: n(a.track) ?? n(a.true_heading),
    subida: n(a.baro_rate) ?? n(a.geom_rate), squawk: t(a.squawk), idade: n(a.seen_pos) ?? 0,
  };
}

const json = (dados: unknown, estado: number, cache: string) =>
  new Response(JSON.stringify(dados), {
    status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  });

export async function avioes(q: URLSearchParams) {
  const num = (k: string) => (q.get(k)?.trim() ? Number(q.get(k)) : NaN);
  const lat = num('lat'), lon = num('lon'), raio = num('raio');
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && raio > 0 && raio <= 460)) return json({ erro: 'Pedido inválido.' }, 400, 'no-store');
  // Uma casa decimal (cerca de 10 km): não revela a posição exata e junta pedidos vizinhos na mesma cache.
  const la = lat.toFixed(1), lo = lon.toFixed(1), mn = Math.min(250, Math.ceil((raio + 10) / MN));
  for (const [fonte, url] of REDES) {
    try {
      const r = await fetch(url(la, lo, mn), {
        headers: { 'user-agent': 'radar-proxy/1.0', accept: 'application/json' },
        signal: AbortSignal.timeout(6_000),
        cf: { cacheTtlByStatus: { '200-299': 8, '300-599': 0 }, cacheEverything: true },
      } as RequestInit);
      if (!r.ok) continue;
      const j = await r.json() as { ac?: Record<string, unknown>[]; aircraft?: Record<string, unknown>[]; now?: number };
      const lista = j.ac ?? j.aircraft;
      if (!Array.isArray(lista)) continue;
      const hora = n(j.now) ?? Date.now();
      const dados: RespostaAvioes = { fonte, hora: hora < 1e11 ? hora * 1000 : hora, avioes: lista.map(lerAviao).filter((a) => a !== null) };
      return json(dados, 200, 'public, max-age=5');
    } catch { /* tenta a rede seguinte */ }
  }
  return json({ erro: 'Nenhuma das redes de recetores respondeu.' }, 502, 'no-store');
}
