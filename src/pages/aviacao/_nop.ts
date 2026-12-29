// Lê o portal público da Eurocontrol (NOP): eventos da rede europeia e a última atualização do centro de operações.
// O portal não tem API: fala com o servidor em GWT-RPC, uma lista de números que apontam para uma tabela de textos.
// Quando a Eurocontrol muda o formato, as ASSINATURAS deixam de ser aceites e a página mostra só a ligação ao portal.
const BASE = 'https://www.public.nm.eurocontrol.int/PUBPORTAL/gateway/spec/';
const PACOTE = 'eurocontrol.cfmu.cua.portal';
const ASSINATURAS = {
  sessao: '2642D3D6BB41FBB043849C950B20593C',
  eventos: 'E0F2FA4EB18DC73795FDA29E669B9E2C',
  noticias: 'FD0507082EBC84FAE82D18806CFE6109',
  permutacao: '4CC85F3348896DE6A6A8731D8972C91A',
};

export interface Evento { titulo: string; locais: { codigo: string; nome: string }[]; aerodromo: boolean; inicio: number; fim: number | null }
export interface Noticia { texto: string; hora: number }
export interface Nop { eventos: Evento[]; noticia: Noticia | null }

// ── datas do GWT: milissegundos em base 64 ──
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$_';
export const deBase64 = (s: string) => [...s].reduce((n, c) => n * 64 + ALFABETO.indexOf(c), 0);
export function paraBase64(n: number) {
  let s = '';
  do { s = ALFABETO[n % 64] + s; n = Math.floor(n / 64); } while (n);
  return s;
}

type Fluxo = { d: (number | string)[]; texto: (i: unknown) => string };
function abrir(resposta: string): Fluxo {
  if (!resposta.startsWith('//OK')) throw new Error('resposta não reconhecida');
  const tudo = JSON.parse(resposta.slice(4)) as unknown[];
  const tabela = tudo.at(-3) as string[];
  if (!Array.isArray(tabela)) throw new Error('resposta não reconhecida');
  return {
    d: tudo.slice(0, -3) as (number | string)[],
    texto: (i) => (typeof i === 'number' && i > 0 ? tabela[i - 1] ?? '' : ''),
  };
}

const classe = (s: string) => /^(java|eurocontrol)\./.test(s);
const PAISES_4 = new Set(['CUBA', 'IRAN', 'IRAQ', 'OMAN', 'MALI', 'CHAD', 'TOGO', 'PERU']);

/** Cada evento ocupa um troço do fluxo e acaba nas datas: número, cinco zeros, início, três sinais, fim, 10. */
export function lerEventos(resposta: string): Evento[] {
  const { d, texto } = abrir(resposta), eventos: Evento[] = [];
  let desde = 0;
  for (let i = 6; i < d.length - 5; i++) {
    if (typeof d[i] !== 'string' || typeof d[i + 4] !== 'string' || d[i + 5] !== 10) continue;
    if (![1, 2, 3, 4, 5].every((j) => d[i - j] === 0)) continue;
    const t = d.slice(desde, i - 6);
    desde = i + 5;

    // título: vem a seguir ao tipo do evento e antes de um zero
    const k = t.findIndex((x, j) => j > 3 && t[j + 1] === 0 && texto(x) && !classe(texto(x))
      && ((t[j - 2] === 0 && t[j - 1] === t[j - 4]) || texto(t[j - 1]).includes('.DetailedEventType/')));
    if (k < 0) continue;

    const locais = new Map<string, string>();
    let aerodromo = false;
    for (let j = k + 1; j < t.length; j++) {
      const codigo = texto(t[j]);
      // aeródromo: cidade, ICAO, IATA, outra vez ICAO, nome
      if (t[j] === t[j + 2] && /^[A-Z]{4}$/.test(codigo) && texto(t[j + 3])) {
        locais.set(codigo, texto(t[j + 3]).trim());
        aerodromo = true;
        j += 3;
      } else if (/^[A-Z]{4}(FIR|UIR|CTA|TMA|ACC)$/.test(codigo) || (/^[A-Z]{4}$/.test(codigo) && !PAISES_4.has(codigo) && !texto(t[j + 1]))) {
        if (!locais.has(codigo)) locais.set(codigo, '');
      }
    }
    const fim = deBase64(d[i + 4] as string);
    eventos.push({
      titulo: texto(t[k]).replace(/\s+/g, ' ').trim(), aerodromo,
      locais: [...locais].map(([codigo, nome]) => ({ codigo, nome })),
      inicio: deBase64(d[i] as string), fim: fim || null,
    });
  }
  return eventos;
}

const ENTIDADES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', uuml: 'ü', ouml: 'ö', auml: 'ä', eacute: 'é', deg: '°', bull: '•' };
export const semHtml = (h: string) => h
  .replace(/<(br|\/div|\/p|\/li)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&(\w+);/g, (_, e) => ENTIDADES[e] ?? ' ')
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Só interessa a «Tactical Update», o resumo do dia escrito pelo centro de operações. */
export function lerNoticia(resposta: string): Noticia | null {
  const { d, texto } = abrir(resposta);
  const i = d.findIndex((x) => texto(x) === 'Tactical Update');
  if (i < 0) return null;
  // o texto em HTML da mesma notícia vem logo a seguir ao título, e as datas ficam pelo meio
  const troco = d.slice(i, i + 45);
  const corpo = troco.map(texto).find((s) => s.startsWith('<div'));
  const datas = troco.filter((x): x is string => typeof x === 'string' && x.length > 3).map(deBase64).filter((x) => x <= Date.now());
  return corpo && datas.length ? { texto: semHtml(corpo).replace(/\s*NMOC Brussels\s*$/, ''), hora: Math.max(...datas) } : null;
}

type Pedir = (servico: string, assinatura: string, nome: string, metodo: string, tipos?: string[], valores?: string, modulo?: string) => Promise<string>;

/** Abre uma sessão de visitante no portal. Também usado pelo mapa de atrasos dos aeroportos. */
export async function abrirPortal(): Promise<{ rpc: Pedir; versao: string }> {
  const pedir = (url: string, opcoes: RequestInit = {}) => fetch(url, { ...opcoes, signal: AbortSignal.timeout(12_000) });
  const inicio = await pedir(BASE);
  const versao = (await inicio.text()).match(/PORTAL\.[\d.]+\d/)?.[0];
  if (!inicio.ok || !versao) throw new Error('portal indisponível');
  const cookies = inicio.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

  const rpc: Pedir = async (servico, assinatura, nome, metodo, tipos = [], valores = '0|', pagina = 'MainPages') => {
    const modulo = `${BASE}${versao}/gwt/${pagina}/`;
    const tabela = [modulo, assinatura, `${PACOTE}.${nome}`, metodo, ...tipos];
    const r = await pedir(modulo + servico, {
      method: 'POST',
      headers: {
        'content-type': 'text/x-gwt-rpc; charset=utf-8', 'x-gwt-module-base': modulo,
        'x-gwt-permutation': ASSINATURAS.permutacao, cookie: cookies,
      },
      body: `7|0|${tabela.length}|${tabela.join('|')}|1|2|3|4|${valores}`,
    });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    return r.text();
  };

  await rpc('mainpages', ASSINATURAS.sessao, 'mainpages.main.MainPageService', 'activatePortalSession');
  return { rpc, versao };
}

export async function lerNop(): Promise<Nop> {
  const { rpc } = await abrirPortal();
  const dia = 86_400_000, hoje = Math.floor(Date.now() / dia) * dia;
  const [eventos, noticias] = await Promise.all([
    rpc('networkevent', ASSINATURAS.eventos, 'networkevent.main.NetworkEventMainService', 'getEventsForCalendar',
      ['eurocontrol.cfmu.common.iem.DateTimePeriod/573018426', 'Z'],
      `2|5|6|5|${paraBase64(hoje + 7 * dia)}|0|1|0|${paraBase64(hoje)}|0|1|0|0|`),
    rpc('headline_news', ASSINATURAS.noticias, 'headline_news.main.HeadlineNews2MainService', 'retrieveOnlineHeadlineNewsItems').catch(() => ''),
  ]);
  let noticia: Noticia | null = null;
  try { noticia = lerNoticia(noticias); } catch { /* fica sem notícia */ }
  return { eventos: lerEventos(eventos), noticia };
}
