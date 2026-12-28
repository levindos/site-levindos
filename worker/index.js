// Intermediário do site: vai buscar dados a fontes que o browser não pode pedir diretamente (CORS)
// e guarda-os uns minutos. Só responde aos endereços desta lista; tudo o resto são as páginas do site.
const FONTES = {
  '/api/meteo/avisos': { url: 'https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json', segundos: 300 },
  '/api/meteo/radar': { url: 'https://api.rainviewer.com/public/weather-maps.json', segundos: 60 },
};

const guardado = new Map();      // caminho → { ate, corpo }

export default {
  async fetch(pedido, env) {
    const { pathname } = new URL(pedido.url);
    const fonte = FONTES[pathname];
    if (!fonte) return env.ASSETS.fetch(pedido);
    if (pedido.method !== 'GET') return new Response('método não aceite', { status: 405 });

    let g = guardado.get(pathname);
    if (!g || g.ate <= Date.now()) {
      try {
        const r = await fetch(fonte.url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        g = { ate: Date.now() + fonte.segundos * 1000, corpo: await r.text() };
        guardado.set(pathname, g);
      } catch (e) {
        console.error(fonte.url, e);
        return new Response('a fonte não respondeu', { status: 502 });
      }
    }
    return new Response(g.corpo, {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${fonte.segundos}` },
    });
  },
};
