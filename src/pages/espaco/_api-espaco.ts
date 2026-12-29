// /api/espaco?fonte=… Corre no servidor (src/worker.ts). Entrega os dados das fontes tal como vêm; quem os lê é a página.
// Só responde aos nomes desta lista. O Cloudflare guarda cada resposta durante os minutos indicados.
interface Fonte { url: string; minutos: number; /** a origem deixa o browser pedir diretamente */ direto?: boolean }

// O CelesTrak pede que cada ficheiro seja descarregado no máximo uma vez a cada 2 horas e bloqueia quem abusa.
const satelites = (grupo: string): Fonte => ({ url: `https://celestrak.org/NORAD/elements/gp.php?GROUP=${grupo}&FORMAT=csv`, minutos: 150, direto: true });
const NOAA = 'https://services.swpc.noaa.gov/products/';

export const FONTES: Record<string, Fonte> = {
  'sat-stations': satelites('stations'),
  'sat-visual': satelites('visual'),
  'sat-gnss': satelites('gnss'),
  'sat-weather': satelites('weather'),
  'sat-science': satelites('science'),
  'sat-last-30-days': satelites('last-30-days'),
  'sat-starlink': satelites('starlink'),
  'sat-fengyun-1c-debris': satelites('fengyun-1c-debris'),
  'sat-cosmos-2251-debris': satelites('cosmos-2251-debris'),
  'sat-iridium-33-debris': satelites('iridium-33-debris'),
  // Sem chave são 15 pedidos por hora.
  lancamentos: { url: 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=12&mode=normal', minutos: 15, direto: true },
  kp: { url: `${NOAA}noaa-planetary-k-index-forecast.json`, minutos: 15, direto: true },
  escalas: { url: `${NOAA}noaa-scales.json`, minutos: 10, direto: true },
  asteroides: { url: 'https://ssd-api.jpl.nasa.gov/cad.api?dist-max=10LD&date-min=now&date-max=%2B30&sort=date&diameter=true', minutos: 360 },
  pessoas: { url: 'https://raw.githubusercontent.com/corquaid/international-space-station-APIs/master/JSON/people-in-space.json', minutos: 360, direto: true },
};

const erro = (texto: string, estado: number) =>
  new Response(JSON.stringify({ erro: texto }), { status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function espaco(q: URLSearchParams) {
  const nome = q.get('fonte') ?? '';
  if (!Object.hasOwn(FONTES, nome)) return erro('Fonte desconhecida.', 400);
  const { url, minutos } = FONTES[nome];
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'espaco-proxy/1.0' },
      signal: AbortSignal.timeout(7_000),      // há fontes que às vezes não respondem ao Cloudflare; a página pede-lhes então diretamente
      // Os erros também ficam guardados 15 minutos, para não insistir com uma fonte que está a recusar.
      cf: { cacheTtlByStatus: { '200-299': minutos * 60, '300-599': 900 }, cacheEverything: true },
    } as RequestInit);
    if (!r.ok) throw new Error(`erro ${r.status}`);
    return new Response(r.body, {
      headers: {
        'content-type': nome.startsWith('sat-') ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
        'cache-control': `public, max-age=${Math.min(minutos, 60) * 60}`,
      },
    });
  } catch {
    return erro('A fonte não respondeu.', 502);
  }
}
