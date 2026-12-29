// /api/espacos?fonte=easa|nop|sigmet|faa e /api/espacos?czib=<número>. Corre no servidor (src/worker.ts).
//   easa   → lista de zonas de conflito em vigor (CZIB); o detalhe de cada uma vem com ?czib=
//   nop    → eventos e notícias da rede europeia (portal público da Eurocontrol)
//   sigmet → fenómenos meteorológicos perigosos para a aviação, em todo o mundo
//   faa    → restrições temporárias nos Estados Unidos (TFR)
import { lerNop, semHtml, type Nop } from './_nop';

const MIN = 60, HORA = 3600;

export interface Zona { id: string; nome: string; pais: string; desde: number; ate: number }
export interface DetalheZona { afetado: string; recomendacao: string }
export interface Sigmet {
  fir: string; nome: string; perigo: string; grau: string; de: number; ate: number;
  base: number | null; topo: number | null; pontos: [number, number][]; texto: string;
}
export interface Restricao { id: string; tipo: string; texto: string }

const json = (dados: unknown, estado: number, cache: string) =>
  new Response(JSON.stringify(dados), {
    status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  });

async function pedir(url: string, segundos: number) {
  const r = await fetch(url, {
    headers: { 'user-agent': 'espacos-proxy/1.0' },
    signal: AbortSignal.timeout(15_000),
    cf: { cacheTtlByStatus: { '200-299': segundos, '300-599': 0 }, cacheEverything: true },
  } as RequestInit);
  if (!r.ok) throw new Error(`erro ${r.status}`);
  return r;
}

async function easa(): Promise<Zona[]> {
  const j = await (await pedir('https://www.easa.europa.eu/en/domains/air-operations/czibs/export-json', 30 * MIN)).json() as
    { conflict_zones?: Record<string, string>[] };
  if (!Array.isArray(j.conflict_zones)) throw new Error('resposta inválida');
  return j.conflict_zones.filter((z) => z.status === 'Active').map((z) => ({
    id: z.Nid, nome: z.name, pais: z.country,
    // só os dias: ao meio-dia UTC são os mesmos em qualquer fuso da Europa
    desde: Date.parse(`${z.issued_date.slice(0, 10)}T12:00:00Z`), ate: Date.parse(`${z.valid_until_date.split('/').reverse().join('-')}T12:00:00Z`) || 0,
  }));
}

/** As páginas da EASA têm 600 KB, quase tudo menus: recorta só os dois campos que interessam. */
async function zona(id: string): Promise<DetalheZona> {
  const pagina = await (await pedir(`https://www.easa.europa.eu/en/node/${id}`, 6 * HORA)).text();
  const campo = (nome: string, ate: string) => {
    const a = pagina.indexOf(`<div class="field-label">${nome}</div>`);
    if (a < 0) return '';
    const i = a + nome.length + 31, f = pagina.indexOf(ate, i);
    return semHtml(pagina.slice(i, f < 0 ? i + 6000 : Math.min(f, i + 12_000)).replace(/>\s+</g, '><'));
  };
  const d = { afetado: campo('Affected Airspace', '<div class="field-wrapper'), recomendacao: campo('Recommendation(s)', '<a href="https://www.easa.europa.eu/contact') };
  if (!d.recomendacao) throw new Error('página não reconhecida');
  return d;
}

async function sigmet(): Promise<Sigmet[]> {
  const r = await pedir('https://aviationweather.gov/api/data/isigmet?format=json', 5 * MIN);
  if (r.status === 204) return [];
  type Ponto = { lat: number; lon: number };
  const lista = await r.json() as { firId: string; firName: string; hazard: string; qualifier?: string; validTimeFrom: number; validTimeTo: number;
    base?: number | null; top?: number | null; coords?: Ponto[] | Ponto[][]; rawSigmet?: string }[];
  const agora = Date.now() / 1000;
  return lista.filter((s) => s.validTimeTo > agora).map((s) => ({
    fir: s.firId, nome: s.firName, perigo: s.hazard, grau: s.qualifier ?? '', de: s.validTimeFrom * 1000, ate: s.validTimeTo * 1000,
    base: s.base ?? null, topo: s.top ?? null, texto: s.rawSigmet ?? '',
    pontos: ((s.coords ?? []) as (Ponto | Ponto[])[]).flat().map((p): [number, number] => [p.lat, p.lon]),
  }));
}

async function faa(): Promise<Restricao[]> {
  const lista = await (await pedir('https://tfr.faa.gov/tfrapi/getTfrList', 15 * MIN)).json() as Record<string, string>[];
  return lista.map((t) => ({ id: t.notam_id, tipo: t.type, texto: t.description.trim() }));
}

// O portal da Eurocontrol exige cinco pedidos e não passa pela cache normal: guarda-se aqui o resultado durante 15 minutos.
let guardado: { hora: number; dados: Nop } | null = null;
async function nop() {
  if (!guardado || Date.now() - guardado.hora > 15 * MIN * 1000) guardado = { hora: Date.now(), dados: await lerNop() };
  return guardado.dados;
}

const FONTES: Record<string, [() => Promise<unknown>, number]> = {
  easa: [easa, 15 * MIN], nop: [nop, 10 * MIN], sigmet: [sigmet, 3 * MIN], faa: [faa, 10 * MIN],
};

export async function espacos(q: URLSearchParams) {
  const czib = q.get('czib') ?? '', fonte = FONTES[q.get('fonte') ?? ''];
  try {
    if (/^\d{1,9}$/.test(czib)) return json(await zona(czib), 200, `public, max-age=${HORA}`);
    if (fonte) return json(await fonte[0](), 200, `public, max-age=${fonte[1]}`);
  } catch {
    return json({ erro: 'A fonte não respondeu.' }, 502, 'no-store');
  }
  return json({ erro: 'Pedido inválido.' }, 400, 'no-store');
}
