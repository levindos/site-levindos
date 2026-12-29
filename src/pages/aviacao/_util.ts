// Peças comuns ao radar e aos espaços aéreos.
export const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export function el(tag: string, classe = '', ...filhos: (string | Node)[]) {
  const e = document.createElement(tag);
  e.className = classe;
  e.append(...filhos);
  return e;
}

export const milhares = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const metros = (pes: number) => milhares(Math.round((pes * 0.3048) / 100) * 100);

const formato = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', ...o });
const fHora = formato({ hour: '2-digit', minute: '2-digit' }), fDia = formato({ day: 'numeric', month: 'short', year: 'numeric' });
export const hora = (ms: number) => fHora.format(ms);
export const dia = (ms: number) => fDia.format(ms).replace(/ de /g, ' ').replace('.', '');

export async function pedir<T>(url: string): Promise<T> {
  const r = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`erro ${r.status}`);
  return r.json();
}

export interface Ponto { lat: number; lon: number }
const RAD = Math.PI / 180;
/** Distância em km e rumo em graus, de a para b. */
export function trajeto(a: Ponto, b: Ponto) {
  const f1 = a.lat * RAD, f2 = b.lat * RAD, dl = (b.lon - a.lon) * RAD;
  const h = Math.sin((f2 - f1) / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  const rumo = Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / RAD;
  return { km: 12742 * Math.asin(Math.min(1, Math.sqrt(h))), rumo: (rumo + 360) % 360 };
}
const VENTOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
export const lado = (graus: number) => VENTOS[Math.round((((graus % 360) + 360) % 360) / 45) % 8];

export const LISBOA: Ponto = { lat: 38.72, lon: -9.14 };
/** Localização do visitante; se não a der, Lisboa. */
export const localizacao = new Promise<Ponto & { motivo: string }>((resolver) => {
  const falhou = (motivo: string) => resolver({ ...LISBOA, motivo });
  if (!navigator.geolocation) return falhou('Este browser não dá a localização.');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolver({ lat: coords.latitude, lon: coords.longitude, motivo: '' }),
    (e) => falhou(e.code === e.PERMISSION_DENIED ? 'Sem autorização para usar a localização.' : 'Não foi possível obter a localização.'),
    { timeout: 12_000, maximumAge: 600_000 },
  );
});
