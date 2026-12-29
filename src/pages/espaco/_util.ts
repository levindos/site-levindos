// Peças comuns aos vários quadros da página do espaço.
import { FONTES } from './_api-espaco';

export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, classe = '', ...filhos: (string | Node)[]) {
  const e = document.createElement(tag);
  e.className = classe;
  e.append(...filhos);
  return e;
}
export function ligacao(url: string, texto: string, classe = 'text-sky-300 hover:underline') {
  const a = el('a', classe, texto);
  if (/^https:\/\//.test(url)) a.href = url;
  return a;
}
/** Lista de pares nome/valor. */
export const pares = (linhas: [string, string][], classe = 'grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3') =>
  el('dl', classe, ...linhas.map(([k, v]) => el('div', 'min-w-0', el('dt', 'text-xs text-slate-400', k), el('dd', 'break-words', v))));

export const milhares = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const dec = (n: number, casas = 1) => n.toFixed(casas).replace('.', ',');

const formato = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', ...o });
const fHora = formato({ hour: '2-digit', minute: '2-digit' });
const fDia = formato({ day: 'numeric', month: 'short' }), fDiaAno = formato({ day: 'numeric', month: 'long', year: 'numeric' }), fSemana = formato({ weekday: 'short' });
type Momento = number | Date;
export const hora = (t: Momento) => fHora.format(t);
export const dia = (t: Momento) => fDia.format(t).replace(/ de /g, ' ').replace('.', '');
export const diaAno = (t: Momento) => fDiaAno.format(t);
export const semana = (t: Momento) => fSemana.format(t).replace('.', '').replace('-feira', '');

/** «3 d 04 h 12 min» até ao instante; com segundos quando pedido. */
export function falta(ms: number, segundos = false) {
  const s = Math.max(0, Math.floor(ms / 1000)), dois = (n: number) => String(n).padStart(2, '0');
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return [d && `${d} d`, (d || h) && `${dois(h)} h`, `${dois(m)} min`, segundos && `${dois(s % 60)} s`].filter(Boolean).join(' ');
}
/** «hoje», «amanhã» ou «daqui a 12 dias», pelo calendário de Lisboa. */
export function daquiA(t: Momento) {
  const n = (x: Momento) => { const [a, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(x).split('-').map(Number); return Date.UTC(a, m - 1, d) / 864e5; };
  const d = n(t) - n(Date.now());
  return d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : d < 60 ? `daqui a ${d} dias` : d < 700 ? `daqui a ${Math.round(d / 30.44)} meses` : `daqui a ${dec(d / 365.25).replace(',0', '')} anos`;
}

/**
 * Pede uma das fontes ao servidor do site; se ele não conseguir, pede à origem, nas que o permitem.
 * A resposta fica guardada no browser durante o tempo da fonte, para recarregar a página não repetir pedidos.
 */
export async function pedir(fonte: string): Promise<Response> {
  const { url, minutos, direto } = FONTES[fonte], chave = `/api/espaco?fonte=${fonte}`;
  const caixa = await globalThis.caches?.open('espaco').catch(() => undefined);
  const guardada = await caixa?.match(chave).catch(() => undefined);
  const idade = guardada ? Date.now() - Number(guardada.headers.get('x-guardado')) : Infinity;
  if (guardada && idade < minutos * 60_000) return guardada;
  const tentar = async (onde: string) => {
    const r = await fetch(onde, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    const texto = await r.text();
    await caixa?.put(chave, new Response(texto, { headers: { 'x-guardado': String(Date.now()) } })).catch(() => {});
    return new Response(texto);
  };
  try {
    return await tentar(chave).catch((e) => { if (direto) return tentar(url); throw e; });
  } catch (e) {
    if (guardada && idade < 2 * 864e5) return guardada;      // antes dados de ontem do que nada
    throw e;
  }
}

export interface Ponto { lat: number; lon: number }
const VENTOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
export const lado = (graus: number) => VENTOS[Math.round((((graus % 360) + 360) % 360) / 45) % 8];
export const coordenadas = ({ lat, lon }: Ponto) =>
  `${dec(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'}, ${dec(Math.abs(lon))}° ${lon < 0 ? 'O' : 'E'}`;
export function distanciaKm(a: Ponto, b: Ponto) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const LISBOA: Ponto = { lat: 38.72, lon: -9.14 };
/** Localização do visitante; se não a der, Lisboa. Nunca sai do aparelho: as contas são todas feitas aqui. */
export const localizacao = new Promise<Ponto & { motivo: string }>((resolver) => {
  const falhou = (motivo: string) => resolver({ ...LISBOA, motivo });
  if (!navigator.geolocation) return falhou('Este browser não dá a localização.');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolver({ lat: coords.latitude, lon: coords.longitude, motivo: '' }),
    (e) => falhou(e.code === e.PERMISSION_DENIED ? 'Sem autorização para usar a localização.' : 'Não foi possível obter a localização.'),
    { timeout: 12_000, maximumAge: 600_000 },
  );
});

/** Repete enquanto a página está à vista. */
export function repetir(f: () => void, ms: number) {
  f();
  setInterval(() => { if (!document.hidden) f(); }, ms);
}
