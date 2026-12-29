// Esquema do sistema solar: ângulos reais, distâncias ao Sol simplificadas (uma órbita por anel).
import { Body, Ecliptic, Equator, GeoVector, HelioVector, Horizon, KM_PER_AU, Observer } from 'astronomy-engine';
import { $, dec, el, lado, LISBOA, localizacao, milhares, repetir } from './_util';

const PLANETAS: [Body, string][] = [
  [Body.Mercury, 'Mercúrio'], [Body.Venus, 'Vénus'], [Body.Earth, 'Terra'], [Body.Mars, 'Marte'],
  [Body.Jupiter, 'Júpiter'], [Body.Saturn, 'Saturno'], [Body.Uranus, 'Urano'], [Body.Neptune, 'Neptuno'],
];
const LUZ = 299_792.458;
const ficha = $('planeta-ficha'), linha = $<SVGLineElement>('planeta-linha');
const grupos = PLANETAS.map(([b]) => $<SVGGElement>(`planeta-${b}`));
const linhas = PLANETAS.map(([b]) => $<HTMLButtonElement>(`linha-${b}`));
let onde = new Observer(LISBOA.lat, LISBOA.lon, 0), fixo: Body | null = null, atual: Body | null = null;
const xy = new Map<Body, [number, number]>();

const km = (b: Body, t: Date) => GeoVector(b, t, true).Length() * KM_PER_AU;
function luz(d: number) {
  const s = Math.round(d / LUZ), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h} h ${m} min` : `${m} min ${s % 60} s`;
}
const altura = (b: Body, t: Date) => { const e = Equator(b, t, onde, true, true); return Horizon(t, onde, e.ra, e.dec, 'normal'); };
function noCeu(b: Body, t: Date) {
  const h = altura(b, t);
  if (h.altitude < 0) return 'abaixo do horizonte';
  const sitio = `a ${lado(h.azimuth)}, ${Math.round(h.altitude)}° de altura`;
  if (altura(Body.Sun, t).altitude > -6) return `${sitio}, mas ainda há luz do dia`;
  return b === Body.Uranus || b === Body.Neptune ? `${sitio}, só com binóculos ou telescópio` : `${sitio}, visível a olho nu`;
}

function posicoes() {
  const t = new Date();
  PLANETAS.forEach(([b], i) => {
    const a = (Ecliptic(HelioVector(b, t)).elon * Math.PI) / 180, r = Number(grupos[i].dataset.raio);
    const p: [number, number] = [500 + r * Math.cos(a), 500 - r * Math.sin(a)];      // visto do norte: rodam ao contrário dos ponteiros
    xy.set(b, p);
    grupos[i].setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`);
  });
}

function distancias() {
  const t = new Date();
  PLANETAS.forEach(([b], i) => { if (b !== Body.Earth) linhas[i].querySelector('[data-km]')!.textContent = `${milhares(km(b, t))} km`; });
  grupos.forEach((g, i) => g.classList.toggle('escolhido', PLANETAS[i][0] === atual));
  linhas.forEach((l, i) => l?.setAttribute('aria-pressed', String(PLANETAS[i][0] === atual)));
  const nome = PLANETAS.find(([b]) => b === atual)?.[1];
  linha.style.display = atual && atual !== Body.Earth ? '' : 'none';
  if (!atual || !nome) { ficha.replaceChildren(el('p', 'text-slate-400', 'Passa o rato por um planeta, ou toca nele, para veres a distância à Terra neste momento.')); return; }
  const doSol = HelioVector(atual, t).Length() * KM_PER_AU;
  const titulo = el('p', 'text-lg font-semibold', nome);
  if (atual === Body.Earth) { ficha.replaceChildren(titulo, el('p', 'text-slate-300', `Estamos aqui, a ${milhares(doSol)} km do Sol. A luz do Sol demora ${luz(doSol)} a chegar.`)); return; }
  const d = km(atual, t), ritmo = (km(atual, new Date(t.getTime() + 60_000)) - d) / 60;
  const [x1, y1] = xy.get(Body.Earth)!, [x2, y2] = xy.get(atual)!;
  for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) linha.setAttribute(k, v.toFixed(1));
  ficha.replaceChildren(
    titulo,
    el('p', 'text-2xl font-bold tabular-nums text-sky-200', `${milhares(d)} km`),
    el('p', 'text-sm text-slate-300', `${dec(d / KM_PER_AU, 2)} vezes a distância da Terra ao Sol. A luz demora ${luz(d)}.`),
    el('p', 'text-sm text-slate-300', `Está a ${ritmo > 0 ? 'afastar-se' : 'aproximar-se'} a ${dec(Math.abs(ritmo))} km/s. A ${milhares(doSol / 1e6)} milhões de km do Sol.`),
    el('p', 'text-sm text-slate-300', `No céu agora: ${noCeu(atual, t)}.`),
  );
}
const mostrar = (b: Body | null) => { atual = b; distancias(); };

PLANETAS.forEach(([b], i) => {
  for (const alvo of [grupos[i], linhas[i]]) {
    if (!alvo) continue;
    alvo.addEventListener('pointerenter', (e) => { if ((e as PointerEvent).pointerType === 'mouse') mostrar(b); });
    alvo.addEventListener('pointerleave', (e) => { if ((e as PointerEvent).pointerType === 'mouse') mostrar(fixo); });
    alvo.addEventListener('click', () => { fixo = fixo === b ? null : b; mostrar(fixo); });
  }
});

posicoes();
repetir(distancias, 1000);
setInterval(posicoes, 60_000);
void localizacao.then((l) => { onde = new Observer(l.lat, l.lon, 0); distancias(); });
