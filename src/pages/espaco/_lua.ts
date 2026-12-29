// Lua: distância, fase, posição em relação à Terra e o ponto da Terra que a tem mesmo por cima. E a Terra em movimento.
import {
  Body, Equator, GeoVector, HelioState, Horizon, Illumination, KM_PER_AU, MoonPhase, NextLunarApsis, Observer, SearchLunarApsis,
  SearchMoonPhase, SearchRiseSet, SiderealTime, type Apsis,
} from 'astronomy-engine';
import { detalhe, instante, iss, observador, type Satelite } from './_satelites';
import { $, coordenadas, dec, dia, distanciaKm, hora, lado, LISBOA, localizacao, milhares, pares, repetir, semana, type Ponto } from './_util';

let onde: Ponto = LISBOA, estacao: Satelite | null = null;
const abriu = Date.now();
const RAD = Math.PI / 180;

const FASES: [number, string][] = [
  [7, 'Lua nova'], [83, 'Lua crescente'], [97, 'Quarto crescente'], [173, 'Gibosa crescente'],
  [187, 'Lua cheia'], [263, 'Gibosa minguante'], [277, 'Quarto minguante'], [353, 'Lua minguante'], [360, 'Lua nova'],
];

/** Ponto da Terra que tem o astro na vertical. */
function porBaixo(b: Body, t: Date): Ponto {
  // coordenadas do equador da data, vistas do centro da Terra
  const e = Equator(b, t, new Observer(0, 0, -6_378_137), true, true);
  return { lat: e.dec, lon: ((((e.ra - SiderealTime(t)) * 15 + 540) % 360) + 360) % 360 - 180 };
}
const distanciaLua = (t: Date) => GeoVector(Body.Moon, t, false).Length() * KM_PER_AU;

/** Parte iluminada, como se vê do hemisfério norte: a crescer, à direita. */
function desenharFase(angulo: number) {
  const k = Math.cos(angulo * RAD), cresce = angulo < 180;
  $('lua-luz').setAttribute('d', `M0-46A46 46 0 0 ${cresce ? 1 : 0} 0 46A${Math.abs(46 * k).toFixed(2)} 46 0 0 ${k > 0 === cresce ? 0 : 1} 0-46Z`);
}

let extremos: { prox: Apsis; a: number; b: number } | null = null, fixos: [string, string][] = [];
function eventos() {
  const t = new Date(), quando = (d?: Date) => (d ? `${semana(d)}, ${dia(d)}, ${hora(d)}` : '—');
  const p1 = SearchLunarApsis(t), p2 = NextLunarApsis(p1), [perto, longe] = p1.kind === 0 ? [p1, p2] : [p2, p1];
  extremos = { prox: p1, a: perto.dist_km, b: longe.dist_km };
  const o = new Observer(onde.lat, onde.lon, 0);
  fixos = [
    ['Nasce', quando(SearchRiseSet(Body.Moon, o, 1, t, 2)?.date)], ['Põe-se', quando(SearchRiseSet(Body.Moon, o, -1, t, 2)?.date)],
    ['Próxima lua cheia', quando(SearchMoonPhase(180, t, 40)?.date)], ['Próxima lua nova', quando(SearchMoonPhase(0, t, 40)?.date)],
    ['Mais perto (perigeu)', `${quando(perto.time.date)}, ${milhares(perto.dist_km)} km`], ['Mais longe (apogeu)', `${quando(longe.time.date)}, ${milhares(longe.dist_km)} km`],
  ];
}

function lua() {
  const t = new Date(), d = distanciaLua(t), ritmo = (distanciaLua(new Date(t.getTime() + 60_000)) - d) * 60;
  const angulo = MoonPhase(t), o = new Observer(onde.lat, onde.lon, 0), e = Equator(Body.Moon, t, o, true, true), h = Horizon(t, o, e.ra, e.dec, 'normal');
  $('lua-km').textContent = `${milhares(d)} km`;
  $('lua-ritmo').textContent = `A ${ritmo > 0 ? 'afastar-se' : 'aproximar-se'} a ${milhares(Math.abs(ritmo))} km/h. A luz demora ${dec(d / 299_792.458, 2)} s.`;
  $('lua-fase').textContent = `${FASES.find(([fim]) => angulo <= fim)![1]}, ${Math.round(Illumination(Body.Moon, t).phase_fraction * 100)}% iluminada`;
  desenharFase(angulo);
  // Esquema visto do norte, com o Sol à direita; a órbita real vai de 356 mil a 407 mil km e aqui está exagerada para se notar.
  const r = 62 + ((d - 356_000) / 51_000) * 22;
  $('lua-orbita').setAttribute('transform', `translate(${(r * Math.cos(angulo * RAD)).toFixed(1)} ${(-r * Math.sin(angulo * RAD)).toFixed(1)})`);
  const p = porBaixo(Body.Moon, t);
  $('lua-dados').replaceChildren(pares([
    ['Mesmo por baixo da Lua', `${coordenadas(p)}, a ${milhares(distanciaKm(onde, p))} km de ti`],
    ['No teu céu', h.altitude > 0 ? `a ${lado(h.azimuth)}, ${Math.round(h.altitude)}° de altura` : 'abaixo do horizonte'],
    ...fixos,
  ], 'grid grid-cols-2 gap-x-4 gap-y-3'));
}

const lugar = (id: string, p: Ponto) => $(id).setAttribute('transform', `translate(${p.lon.toFixed(2)} ${(-p.lat).toFixed(2)})`);
function mapa() {
  const t = new Date(), sol = porBaixo(Body.Sun, t);
  lugar('mapa-sol', sol); lugar('mapa-lua', porBaixo(Body.Moon, t)); lugar('mapa-tu', onde);
  // Fronteira entre o dia e a noite.
  const dec0 = Math.abs(sol.lat) < 0.05 ? 0.05 : sol.lat, polo = dec0 > 0 ? 90 : -90, f: string[] = [];
  for (let x = -180; x <= 180; x += 3) f.push(`${x} ${(Math.atan(Math.cos((x - sol.lon) * RAD) / Math.tan(dec0 * RAD)) / RAD).toFixed(1)}`);
  $('mapa-noite').setAttribute('d', `M-180 ${polo}L${f.join('L')}L180 ${polo}Z`);
  if (!estacao) return;
  const o = observador(onde), agora = t.getTime(), v = detalhe(estacao, instante(agora), o);
  if (!v) return;
  $('mapa-iss').style.display = '';
  lugar('mapa-iss', v);
  $('mapa-iss').querySelector('text')!.setAttribute('x', String(Math.max(-168, Math.min(168, v.lon)) - v.lon));
  $('mapa-iss-texto').textContent = `A Estação Espacial está a ${milhares(v.altitude)} km de altitude, a ${milhares(v.kms * 3600)} km/h.`;
  let c = '', antes = NaN;
  for (let m = 0; m <= 92; m++) {
    const q = detalhe(estacao, instante(agora + m * 60_000), o);
    if (!q) break;
    c += `${Math.abs(q.lon - antes) < 180 ? 'L' : 'M'}${q.lon.toFixed(1)} ${(-q.lat).toFixed(1)}`;
    antes = q.lon;
  }
  $('mapa-iss-rota').setAttribute('d', c);
}

// ── a Terra em movimento ──
/** Velocidade da superfície, em km/h, à latitude dada (elipsoide WGS84 e dia sideral). */
function rotacao(lat: number) {
  const s = Math.sin(lat * RAD), n = 6378.137 / Math.sqrt(1 - 0.00669438 * s * s);
  return ((2 * Math.PI * n * Math.cos(lat * RAD)) / 86_164.0905) * 3600;
}
function terra() {
  const v = HelioState(Body.Earth, new Date()), kms = (Math.hypot(v.vx, v.vy, v.vz) * KM_PER_AU) / 86_400;
  const s = (Date.now() - abriu) / 1000, aqui = rotacao(onde.lat);
  $('terra-rot').textContent = `${milhares(aqui)} km/h`;
  $('terra-trans').textContent = `${milhares(kms * 3600)} km/h`;
  $('terra-trans-s').textContent = `${dec(kms, 2)} km por segundo, à volta do Sol. Varia entre 29,3 em julho e 30,3 em janeiro.`;
  $('terra-km').textContent = `${milhares(kms * s)} km`;
  $('terra-km-rot').textContent = `Mais ${dec((aqui * s) / 3600)} km só com a rotação, sem saíres do lugar.`;
}

eventos();
repetir(lua, 1000);
repetir(mapa, 10_000);
repetir(terra, 250);
setInterval(eventos, 600_000);
void localizacao.then((l) => { onde = l; eventos(); lua(); mapa(); });
void iss().then((s) => { estacao = s; mapa(); }).catch(() => { $('mapa-iss-texto').textContent = ''; });
