// Eclipses e outros acontecimentos no céu, calculados no browser.
import {
  Body, EclipseKind, Equator, Horizon, Illumination, NextGlobalSolarEclipse, NextLunarEclipse, Observer, SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse, SearchLunarEclipse, SearchMaxElongation, SearchPlanetApsis, SearchRelativeLongitude, SearchSunLongitude, Seasons,
} from 'astronomy-engine';
import { $, daquiA, dia, diaAno, el, hora, LISBOA, localizacao } from './_util';

const QUANTOS = 6, DIA = 864e5;
const TIPO: Record<EclipseKind, string> = { [EclipseKind.Penumbral]: 'Penumbral', [EclipseKind.Partial]: 'Parcial', [EclipseKind.Annular]: 'Anular', [EclipseKind.Total]: 'Total' };
/** Onde se vê melhor cada eclipse do Sol (faixa central ou, nos parciais, zona). */
const ZONAS: Record<string, string> = {
  '2027-02-06': 'Chile, Argentina, Uruguai, Brasil e Golfo da Guiné', '2027-08-02': 'sul de Espanha, Norte de África e Arábia Saudita',
  '2028-01-26': 'Equador, Peru, Brasil, Portugal e Espanha', '2028-07-22': 'Austrália e Nova Zelândia', '2029-01-14': 'América do Norte e Central',
  '2029-06-12': 'Ártico, Escandinávia e norte da América', '2029-07-11': 'sul do Chile e da Argentina', '2029-12-05': 'Antártida e sul da Argentina e do Chile',
  '2030-06-01': 'Argélia, Tunísia, Grécia, Turquia, Rússia, China e Japão', '2030-11-25': 'Namíbia, Botsuana, África do Sul e Austrália',
};
interface Linha { t: Date; tipo: string; aqui: string; ve: boolean; extra?: string }

const alturaDe = (b: Body, t: Date, o: Observer) => { const e = Equator(b, t, o, true, true); return Horizon(t, o, e.ra, e.dec, 'normal').altitude; };

function solares(o: Observer): Linha[] {
  const r: Linha[] = [];
  for (let g = SearchGlobalSolarEclipse(new Date()); r.length < QUANTOS; g = NextGlobalSolarEclipse(g.peak)) {
    const t = g.peak.date, l = SearchLocalSolarEclipse(new Date(t.getTime() - DIA), o);
    let aqui = 'não se vê daqui', ve = false;
    if (Math.abs(l.peak.time.date.getTime() - t.getTime()) < DIA && Math.max(l.partial_begin.altitude, l.peak.altitude, l.partial_end.altitude) > 0) {
      ve = true;
      const ini = l.partial_begin, fim = l.partial_end;
      const horas = `${ini.altitude > 0 ? `das ${hora(ini.time.date)}` : 'desde o nascer do sol'} ${fim.altitude > 0 ? `às ${hora(fim.time.date)}` : 'ao pôr do sol'}`;
      const maximo = `${l.kind === EclipseKind.Partial ? `parcial, com ${Math.min(99, Math.round(l.obscuration * 100))}% do Sol tapado` : TIPO[l.kind].toLowerCase()}`;
      aqui = `daqui: ${maximo}${l.peak.altitude > 0 ? ` às ${hora(l.peak.time.date)}` : ' (o máximo é com o Sol já posto)'}, ${horas}`;
    }
    r.push({ t, tipo: TIPO[g.kind], aqui, ve, extra: ZONAS[t.toISOString().slice(0, 10)] });
  }
  return r;
}
function lunares(o: Observer): Linha[] {
  const r: Linha[] = [];
  for (let e = SearchLunarEclipse(new Date()); r.length < QUANTOS; e = NextLunarEclipse(e.peak)) {
    const t = e.peak.date, meia = (e.sd_partial || e.sd_penum) * 60_000, a = [-meia, 0, meia].map((d) => alturaDe(Body.Moon, new Date(t.getTime() + d), o));
    const ve = Math.max(...a) > 0, periodo = `das ${hora(t.getTime() - meia)} às ${hora(t.getTime() + meia)}, máximo às ${hora(t)}`;
    r.push({
      t, tipo: TIPO[e.kind], ve, aqui: !ve ? 'não se vê daqui' : `daqui: ${periodo}${Math.min(...a) > 0 ? '' : ' (só parte, com a Lua a nascer ou a pôr-se)'}`,
      extra: e.kind === EclipseKind.Penumbral ? 'só um escurecer ligeiro, difícil de notar' : e.kind === EclipseKind.Partial ? `${Math.max(1, Math.round(e.obscuration * 100))}% da Lua na sombra` : e.kind === EclipseKind.Total ? `${Math.round(e.sd_total * 2)} minutos de totalidade` : undefined,
    });
  }
  return r;
}
const desenhar = (id: string, l: Linha[]) => $(id).replaceChildren(...l.map((x) => el('li', `rounded-xl border p-3 ${x.ve ? 'border-amber-400/40 bg-amber-400/5' : 'border-slate-800 bg-slate-950/40'}`,
  el('div', 'flex flex-wrap items-baseline justify-between gap-x-3', el('span', 'font-semibold', diaAno(x.t)), el('span', 'text-sm text-slate-400', daquiA(x.t))),
  el('p', 'text-sm', el('span', 'text-slate-200', x.tipo), ...(x.extra ? [el('span', 'text-slate-400', ` · ${x.extra}`)] : [])),
  el('p', `text-sm ${x.ve ? 'text-amber-200' : 'text-slate-500'}`, x.aqui))));

// ── calendário ──
/** Chuvas de estrelas: longitude do Sol no máximo e meteoros por hora em céu perfeito (International Meteor Organization). */
const CHUVAS: [string, number, number][] = [
  ['Quadrântidas', 283.15, 80], ['Líridas', 32.32, 18], ['Eta Aquáridas', 45.5, 50], ['Perseidas', 140, 100],
  ['Oriónidas', 208, 20], ['Leónidas', 235.27, 10], ['Gemínidas', 262.2, 150],
];
const EXTERIORES: [Body, string][] = [[Body.Mars, 'Marte'], [Body.Jupiter, 'Júpiter'], [Body.Saturn, 'Saturno']];

function calendario() {
  const agora = new Date(), l: { t: Date; o: string; extra: string }[] = [];
  for (const [n, lon, zhr] of CHUVAS) {
    const t = SearchSunLongitude(lon + 0.38, agora, 370)      // as longitudes são de J2000; 0,38° é a precessão até agora
      ?.date;
    if (t) l.push({ t, o: `Chuva de estrelas: ${n}`, extra: `até ${zhr} por hora em céu escuro; Lua a ${Math.round(Illumination(Body.Moon, t).phase_fraction * 100)}%` });
  }
  for (const a of [agora.getUTCFullYear(), agora.getUTCFullYear() + 1]) {
    const s = Seasons(a);
    l.push({ t: s.mar_equinox.date, o: 'Equinócio da primavera', extra: `às ${hora(s.mar_equinox.date)}` }, { t: s.jun_solstice.date, o: 'Solstício de verão', extra: `dia mais longo do ano, às ${hora(s.jun_solstice.date)}` },
      { t: s.sep_equinox.date, o: 'Equinócio do outono', extra: `às ${hora(s.sep_equinox.date)}` }, { t: s.dec_solstice.date, o: 'Solstício de inverno', extra: `dia mais curto do ano, às ${hora(s.dec_solstice.date)}` });
  }
  const ap = SearchPlanetApsis(Body.Earth, agora);
  l.push({ t: ap.time.date, o: ap.kind === 0 ? 'Terra mais perto do Sol' : 'Terra mais longe do Sol', extra: `${(ap.dist_km / 1e6).toFixed(1).replace('.', ',')} milhões de km` });
  for (const [b, n] of EXTERIORES) l.push({ t: SearchRelativeLongitude(b, 0, agora).date, o: `${n} em oposição`, extra: 'melhor altura para o ver: visível toda a noite' });
  const v = SearchMaxElongation(Body.Venus, agora);
  l.push({ t: v.time.date, o: 'Vénus no maior afastamento do Sol', extra: v.visibility === 'morning' ? 'visível antes do nascer do sol' : 'visível depois do pôr do sol' });
  $('calendario').replaceChildren(...l.filter((x) => x.t > agora).sort((a, b) => +a.t - +b.t).slice(0, 10).map((x) => el('li', 'flex gap-3 py-2',
    el('span', 'w-16 shrink-0 font-medium tabular-nums', dia(x.t)), el('span', 'min-w-0 flex-1', x.o, el('span', 'block text-sm text-slate-400', `${daquiA(x.t)}, ${x.extra}`)))));
}

function eclipses(lat: number, lon: number) {
  const o = new Observer(lat, lon, 0);
  desenhar('eclipses-sol', solares(o)); desenhar('eclipses-lua', lunares(o));
}
eclipses(LISBOA.lat, LISBOA.lon);
calendario();
void localizacao.then((l) => { if (!l.motivo) eclipses(l.lat, l.lon); });
