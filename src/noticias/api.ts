// /api/noticias: as últimas notícias dos jornais, já juntas e sem repetições. Corre no servidor (src/worker.ts).
// Acrescentar ou tirar um jornal é mexer nesta lista.
const FONTES: [nome: string, rss: string, cor: string][] = [
  ['RTP', 'https://www.rtp.pt/noticias/rss', '#5aa9ff'],
  ['Observador', 'https://feeds.feedburner.com/obs-ultimas', '#ffb547'],
  ['CNN Portugal', 'https://cnnportugal.iol.pt/rss.xml', '#9fb4c8'],
  ['N. ao Minuto', 'https://www.noticiasaominuto.com/rss/ultima-hora', '#c792ea'],
  ['Expresso', 'https://feeds.feedburner.com/expresso-geral', '#f78c6c'],
  ['ECO', 'https://eco.sapo.pt/feed/', '#33d1c4'],
  ['Negócios', 'https://www.jornaldenegocios.pt/rss', '#8bd17c'],
];
const MIN = 60_000;
const JANELA = 6 * 60 * MIN;   // só notícias das últimas 6 horas
const MAXIMO = 60;
const POR_JORNAL = 12;         // para um jornal que publica muito não abafar os outros
const LETRAS = 400_000;        // há RSS com mais de 3 MB; as notícias recentes vêm no princípio
const GUARDAR = 2 * MIN;

export interface Noticia { fonte: string; cor: string; titulo: string; link: string; data: number }
export interface RespostaNoticias { hora: number; noticias: Noticia[]; falharam: string[] }

const MESES = ['jan', 'feb|fev', 'mar', 'apr|abr', 'may|mai', 'jun', 'jul', 'aug|ago', 'sep|set', 'oct|out', 'nov', 'dec|dez'];
const FUSOS: Record<string, number> = { gmt: 0, ut: 0, utc: 0, z: 0, wet: 0, west: 60, cet: 60, cest: 120 };
const fLisboa = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });

/** Minutos que Lisboa leva de avanço sobre a hora universal. */
function avancoLisboa(ms: number) {
  const p = Object.fromEntries(fLisboa.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms) / MIN);
}

/** Datas dos RSS, em inglês ou português: "Tue, 10 Nov 2026 19:30:00 +0000" ou "2026-11-10T19:30:00Z". Sem fuso, é hora de Lisboa. */
export function lerData(s: string): number | null {
  let utc: number, fuso: string | undefined;
  let m = /(\d{1,2}) ([a-z]{3})[a-zç]*\.? (\d{4}) (\d{1,2}):(\d\d)(?::(\d\d))?\s*([+-]\d\d:?\d\d|[a-z]{1,5})?/i.exec(s);
  if (m) {
    const mes = MESES.findIndex((x) => x.split('|').includes(m![2].toLowerCase()));
    if (mes < 0) return null;
    utc = Date.UTC(+m[3], mes, +m[1], +m[4], +m[5], +(m[6] ?? 0));
    fuso = m[7];
  } else {
    m = /(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?\s*(Z|[+-]\d\d:?\d\d)?/.exec(s);
    if (!m) return null;
    utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
    fuso = m[7];
  }
  if (fuso && /^[+-]/.test(fuso)) {
    const minutos = Number(fuso.slice(1, 3)) * 60 + Number(fuso.slice(-2));
    return utc - (fuso[0] === '-' ? -minutos : minutos) * MIN;
  }
  return utc - (FUSOS[fuso?.toLowerCase() ?? ''] ?? avancoLisboa(utc)) * MIN;
}

const ENTIDADES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', hellip: '…', euro: '€', ordm: 'º', ordf: 'ª', deg: '°', middot: '·', bull: '•',
};
const ACENTOS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' };
const desentidade = (t: string) => t.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (tudo, hex, num, nome) => {
  if (nome) {
    const a = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(nome);
    return a ? (a[1] + ACENTOS[a[2].toLowerCase()]).normalize('NFC') : ENTIDADES[nome] ?? tudo;
  }
  const n = hex ? parseInt(hex, 16) : Number(num);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : tudo;
});
const semCdata = (t: string) => t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
const semHtml = (t: string) => t.replace(/<\/?[a-z][^>]*>/gi, ' ');
// Duas passagens: há jornais que mandam os títulos com o HTML escapado duas vezes.
const limpar = (t: string) => desentidade(semHtml(desentidade(semHtml(semCdata(t))))).replace(/\s+/g, ' ').trim();

function campo(corpo: string, ...nomes: string[]) {
  for (const n of nomes) {
    const m = new RegExp(`<(?:\\w+:)?${n}(?:\\s[^>]*)?(?<!/)>([\\s\\S]*?)</(?:\\w+:)?${n}>`, 'i').exec(corpo);
    if (m) return semCdata(m[1]).trim();
  }
  return '';
}

export function lerFeed(xml: string) {
  const itens: { titulo: string; link: string; data: number }[] = [];
  for (const [, , corpo] of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const titulo = limpar(campo(corpo, 'title'));
    const link = desentidade(campo(corpo, 'link') || /<link\b[^>]*href=["']([^"']+)/i.exec(corpo)?.[1] || campo(corpo, 'guid')).trim();
    const data = lerData(campo(corpo, 'pubDate', 'published', 'date', 'updated'));
    if (titulo && data !== null && /^https?:\/\//i.test(link)) itens.push({ titulo, link, data });
  }
  return itens;
}

/** A mesma notícia (da Lusa, por exemplo) em vários jornais: fica a primeira a sair. Devolve da mais recente para a mais antiga. */
export function semRepetidas(todas: Noticia[]) {
  const unicas: { n: Noticia; norm: string; palavras: Set<string> }[] = [];
  for (const n of [...todas].sort((a, b) => a.data - b.data)) {
    const norm = n.titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const palavras = new Set(norm.split(' ').filter((p) => p.length > 2));
    const repetida = unicas.some((u) => {
      if (norm === u.norm) return true;
      if (palavras.size < 4 || u.palavras.size < 4) return false;
      let comum = 0;
      for (const p of palavras) if (u.palavras.has(p)) comum++;
      return comum >= 3 && comum / (palavras.size + u.palavras.size - comum) >= 0.7;
    });
    if (!repetida) unicas.push({ n, norm, palavras });
  }
  return unicas.map((u) => u.n).reverse();
}

/** Lê só o princípio da resposta. */
async function lerInicio(r: Response) {
  const letras = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? 'utf-8';   // o Negócios usa iso-8859-1
  const leitor = r.body!.pipeThrough(new TextDecoderStream(letras)).getReader();
  let texto = '';
  while (texto.length < LETRAS) {
    const { done, value } = await leitor.read();
    if (done) return texto;
    texto += value;
  }
  void leitor.cancel().catch(() => {});
  return texto;
}

async function pedirFonte([fonte, url, cor]: (typeof FONTES)[number]): Promise<Noticia[]> {
  const r = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; noticias-proxy/1.0)', accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8' },
    signal: AbortSignal.timeout(8_000),
    cf: { cacheTtlByStatus: { '200-299': 120, '300-599': 0 }, cacheEverything: true },
  } as RequestInit);
  if (!r.ok) throw new Error(`erro ${r.status}`);
  const xml = await lerInicio(r);
  if (!/<(rss|feed|rdf:RDF)\b/i.test(xml)) throw new Error('não é um RSS');
  const agora = Date.now();
  return lerFeed(xml).filter((x) => x.data > agora - JANELA && x.data < agora + 5 * MIN)
    .sort((a, b) => b.data - a.data).slice(0, POR_JORNAL).map((x) => ({ fonte, cor, ...x }));
}

let guardada: RespostaNoticias | null = null;

export async function noticias() {
  const agora = Date.now();
  if (!guardada || agora - guardada.hora > GUARDAR) {
    const res = await Promise.allSettled(FONTES.map(pedirFonte));
    const falharam = FONTES.filter((_, i) => res[i].status === 'rejected').map(([nome]) => nome);
    if (falharam.length === FONTES.length) {
      if (!guardada) return Response.json({ erro: 'Os jornais não responderam.' }, { status: 502, headers: { 'cache-control': 'no-store' } });
    } else {
      const todas = res.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      guardada = { hora: agora, noticias: semRepetidas(todas).slice(0, MAXIMO), falharam };
    }
  }
  return Response.json(guardada, { headers: { 'cache-control': 'public, max-age=60' } });
}
