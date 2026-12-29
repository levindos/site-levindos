// Pequeno servidor do site. Só responde a /api/*; tudo o resto são os ficheiros estáticos de ./dist.
// Existe porque há fontes que não deixam o browser pedir-lhes os dados diretamente.
import { noticias } from './noticias/api';
import { AEROPORTOS } from './pages/aeroportos/_dados';
import { atrasos } from './pages/aeroportos/_api-atrasos';
import { avioes } from './pages/aviacao/_api-avioes';
import { espacos } from './pages/aviacao/_api-espacos';
import { espaco } from './pages/espaco/_api-espaco';

const ORIGEM = `https://aviationweather.gov/api/data/metar?format=json&hours=3&ids=${AEROPORTOS.map((a) => a.icao).join(',')}`;

interface Env { ASSETS: { fetch(pedido: Request): Promise<Response> } }

const json = (dados: unknown, estado: number, cache: string) =>
  new Response(JSON.stringify(dados), {
    status: estado, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
  });

async function metar() {
  try {
    // O Cloudflare guarda a resposta 5 minutos, para não repetir pedidos à origem.
    const r = await fetch(ORIGEM, {
      headers: { 'user-agent': 'metar-proxy/1.0' },
      signal: AbortSignal.timeout(15_000),
      cf: { cacheTtlByStatus: { '200-299': 300, '300-599': 0 }, cacheEverything: true },
    } as RequestInit);
    if (!r.ok) throw new Error(`erro ${r.status}`);
    const lista: { icaoId?: string; rawOb?: string; obsTime?: number }[] = r.status === 204 ? [] : await r.json();
    const ultimos: Record<string, { codigo: string; hora: number }> = {};
    for (const { icaoId, rawOb, obsTime } of lista) {
      if (!icaoId || !rawOb || !obsTime) continue;
      const hora = obsTime * 1000;
      if (hora > (ultimos[icaoId]?.hora ?? 0)) ultimos[icaoId] = { codigo: rawOb, hora };
    }
    return json(ultimos, 200, 'public, max-age=120');
  } catch {
    return json({ erro: 'A fonte dos METAR não respondeu.' }, 502, 'no-store');
  }
}

export default {
  fetch(pedido: Request, env: Env) {
    const url = new URL(pedido.url);
    switch (url.pathname) {
      case '/api/metar': return metar();
      case '/api/atrasos': return atrasos();
      case '/api/avioes': return avioes(url.searchParams);
      case '/api/espacos': return espacos(url.searchParams);
      case '/api/espaco': return espaco(url.searchParams);
      case '/api/noticias': return noticias();
      default: return env.ASSETS.fetch(pedido);
    }
  },
};
