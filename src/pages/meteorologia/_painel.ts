// Painel de meteorologia: vai buscar os dados, guarda-os no browser e desenha a página.
import { AVISO_CORES, CONDICOES, LOCAIS, REGIOES, type Local, type Nivel } from './_dados';
import { astros } from './_astros';
import mapa from './_mapa.json';
import { sitioAtual, type Sitio } from './_sitio';

const MIN = 60_000;
const HORA = 60 * MIN;
const URL_TEMPO =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${LOCAIS.map((l) => l.lat).join(',')}&longitude=${LOCAIS.map((l) => l.lon).join(',')}` +
  '&current=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
  '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=2';
/** Pedido mais completo, só para o quadro «Tempo agora». As coordenadas vão arredondadas a cerca de 1 km. */
const urlDetalhe = (s: Sitio) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${s.lat.toFixed(2)}&longitude=${s.lon.toFixed(2)}` +
  '&current=temperature_2m,apparent_temperature,relative_humidity_2m,pressure_msl,weather_code,is_day,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
  '&hourly=relative_humidity_2m,pressure_msl,dew_point_2m,visibility,uv_index,precipitation_probability' +
  '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=1';

type N = number | null;
interface Tempo {
  temp: N; codigo: N; dia: boolean; chuva: N; vento: N; dir: N; rajadas: N;
  max: [N, N]; min: [N, N]; chuvaDia: [N, N];      // [hoje, amanhã]
}
interface Extremos { agora: N; max: N; min: N }
interface Detalhe {
  sitio: Sitio; hora: number; fuso: string;
  temp: N; sensacao: N; codigo: N; dia: boolean; max: N; min: N;
  chuva: N; chuvaDia: N; vento: N; dir: N; rajadas: N; condensacao: N; visibilidade: N;
  humidade: Extremos; pressao: Extremos; uv: Extremos; probabilidade: Extremos;
}
interface Aviso { nivel: Nivel; tipo: string; inicio: number; fim: number; texto: string }
interface Guardado<T> { hora: number; dados: T }

const estado = {
  tempo: ler<Guardado<Tempo[]>>('tempo'),
  avisos: null as Guardado<Record<string, Aviso[]>> | null,
  radar: null as { host: string; path: string; time: number } | null,
  erro: {} as Record<string, string | null>,
  detalhe: null as Detalhe | null,
  local: null as Sitio | null,      // null enquanto se espera pela localização
  nota: '',                         // porque é que não se está a usar a localização atual
};
if (estado.tempo?.dados?.length !== LOCAIS.length) estado.tempo = null;   // a lista de locais mudou

// ── utilitários ──
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const p2 = (n: number) => String(n).padStart(2, '0');
const num = (x: number, casas = 0) => x.toFixed(casas).replace(/^-(0(\.0+)?)$/, '$1').replace('.', ',');
const valor = (x: unknown): N => (typeof x === 'number' && isFinite(x) ? x : null);
const vazio = '<span class="text-slate-500">—</span>';

function ler<T>(nome: string): T | null {
  try { return JSON.parse(localStorage.getItem(`meteo_${nome}`) ?? 'null'); } catch { return null; }
}
function gravar(nome: string, v: unknown) {
  try { localStorage.setItem(`meteo_${nome}`, JSON.stringify(v)); } catch { /* sem armazenamento */ }
}

async function pedir(url: string) {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new Error('a fonte não respondeu');
  }
  if (r.status === 429) throw new Error('limite de pedidos atingido');
  if (!r.ok) throw new Error(`erro ${r.status}`);
  try { return await r.json(); } catch { throw new Error('resposta inválida'); }
}

// ── horas: sempre as de Lisboa, mesmo que a página seja vista noutro fuso ──
const formato = (timeZone: string) => new Intl.DateTimeFormat('en-GB', {
  timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric',
});
const formatoLisboa = formato('Europe/Lisbon');
/** Data cujos campos UTC são os do relógio de Lisboa (ou do fuso dado). Serve só para mostrar e comparar dias. */
function lisboa(ms: number, f = formatoLisboa) {
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second));
}
const hhmm = (ms: number) => { const d = lisboa(ms); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
/** "2026-11-10T18:00:00" (hora de Portugal) → milissegundos. */
function horaIPMA(s: string) {
  const falsa = Date.parse(`${s}Z`);
  return falsa - (lisboa(falsa).getTime() - falsa);
}

// ── vento ──
const PONTOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const SETAS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const oitavo = (g: number) => Math.round((((g % 360) + 360) % 360) / 45) % 8;
const deOnde = (g: number) => PONTOS[oitavo(g)];
const paraOnde = (g: number) => SETAS[oitavo(g + 180)];      // a seta aponta para onde o vento vai

// ═════════════ DADOS ═════════════
async function obterTempo() {
  const j = await pedir(URL_TEMPO);
  if (!Array.isArray(j) || j.length !== LOCAIS.length) throw new Error('resposta incompleta');
  const dados: Tempo[] = j.map((r) => {
    const c = r?.current ?? {}, d = r?.daily ?? {};
    const dois = (k: string): [N, N] => [valor(d[k]?.[0]), valor(d[k]?.[1])];
    return {
      temp: valor(c.temperature_2m), codigo: valor(c.weather_code), dia: c.is_day !== 0,
      chuva: valor(c.precipitation), vento: valor(c.wind_speed_10m), dir: valor(c.wind_direction_10m),
      rajadas: valor(c.wind_gusts_10m),
      max: dois('temperature_2m_max'), min: dois('temperature_2m_min'), chuvaDia: dois('precipitation_sum'),
    };
  });
  estado.tempo = { hora: Date.now(), dados };
  gravar('tempo', estado.tempo);
}

async function obterDetalhe() {
  for (;;) {
    const s = estado.local;
    if (!s) return;
    let j;
    try {
      j = await pedir(urlDetalhe(s));
    } catch (e) {
      if (s !== estado.local) continue;      // mudou de cidade entretanto: pede a nova
      throw e;
    }
    if (s !== estado.local) continue;
    const c = j?.current, h = j?.hourly ?? {}, d = j?.daily ?? {};
    if (valor(c?.temperature_2m) === null) throw new Error('resposta sem dados');
    const i = (h.time ?? []).findIndex((t: string) => t.slice(0, 13) === String(c.time).slice(0, 13));
    const extremos = (k: string, agora?: unknown): Extremos => {
      const v = ((h[k] ?? []) as unknown[]).map(valor).filter((x) => x !== null);
      const a = agora === undefined ? valor(h[k]?.[i]) : valor(agora);
      if (a !== null) v.push(a);      // o valor atual pode passar os das horas certas
      return { agora: a, max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null };
    };
    estado.detalhe = {
      sitio: s, hora: Date.now(), fuso: j.timezone ?? 'Europe/Lisbon',
      temp: valor(c.temperature_2m), sensacao: valor(c.apparent_temperature), codigo: valor(c.weather_code), dia: c.is_day !== 0,
      max: valor(d.temperature_2m_max?.[0]), min: valor(d.temperature_2m_min?.[0]),
      chuva: valor(c.precipitation), chuvaDia: valor(d.precipitation_sum?.[0]),
      vento: valor(c.wind_speed_10m), dir: valor(c.wind_direction_10m), rajadas: valor(c.wind_gusts_10m),
      condensacao: valor(h.dew_point_2m?.[i]), visibilidade: valor(h.visibility?.[i]),
      humidade: extremos('relative_humidity_2m', c.relative_humidity_2m ?? null), pressao: extremos('pressure_msl', c.pressure_msl ?? null),
      uv: extremos('uv_index'), probabilidade: extremos('precipitation_probability'),
    };
    return;
  }
}

async function obterAvisos() {
  const j = await pedir('https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json');
  if (!Array.isArray(j)) throw new Error('resposta inválida');
  const porArea: Record<string, Aviso[]> = {};
  for (const w of j) {
    if (!(w.awarenessLevelID in AVISO_CORES)) continue;       // «green» = sem aviso
    const inicio = horaIPMA(w.startTime), fim = horaIPMA(w.endTime);
    if (isNaN(inicio) || isNaN(fim)) continue;
    (porArea[w.idAreaAviso] ??= []).push({
      nivel: w.awarenessLevelID, tipo: String(w.awarenessTypeName ?? '').trim(), inicio, fim,
      texto: String(w.text ?? '').trim(),
    });
  }
  for (const a in porArea) porArea[a] = juntar(porArea[a]);
  estado.avisos = { hora: Date.now(), dados: porArea };
}

/** Junta períodos seguidos do mesmo tipo e nível (06–12 + 12–18 → 06–18). */
function juntar(lista: Aviso[]) {
  const chave = (a: Aviso) => `${a.tipo}|${a.nivel}`;
  lista.sort((a, b) => chave(a).localeCompare(chave(b)) || a.inicio - b.inicio);
  const juntos: Aviso[] = [];
  for (const a of lista) {
    const u = juntos.at(-1);
    if (u && chave(u) === chave(a) && a.inicio <= u.fim) {
      u.fim = Math.max(u.fim, a.fim);
      if (!u.texto.includes(a.texto)) u.texto = `${u.texto} ${a.texto}`.trim();
    } else juntos.push({ ...a });
  }
  return juntos.sort((a, b) => a.inicio - b.inicio);
}

/** Avisos em vigor ou que começam até ao fim de amanhã; null se ainda não há dados. */
function avisosDe(l: Sitio): Aviso[] | null {
  if (!estado.avisos) return null;
  const agora = Date.now(), hoje = diaDe(agora);
  return (estado.avisos.dados[l.area ?? ''] ?? []).filter((a) => a.fim > agora && diaDe(a.inicio) - hoje < 2);
}
const diaDe = (ms: number) => Math.floor(lisboa(ms).getTime() / (24 * HORA));

/** «até 22:00», «amanhã 06:00–18:00» */
function janela(a: Aviso) {
  const agora = Date.now(), hoje = diaDe(agora);
  const dia = (ms: number) => {
    const n = diaDe(ms) - hoje, d = lisboa(ms);
    return n === 0 ? '' : n === 1 ? 'amanhã ' : `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)} `;
  };
  const meiaNoite = hhmm(a.fim) === '00:00', dias = diaDe(a.fim) - diaDe(a.inicio);
  if (a.inicio <= agora) {
    return meiaNoite && diaDe(a.fim) - hoje === 1 ? 'até ao fim do dia' : `até ${dia(a.fim)}${hhmm(a.fim)}`;
  }
  const fim = meiaNoite && dias === 1 ? '24:00' : (dias === 0 ? '' : dia(a.fim)) + hhmm(a.fim);
  return `${dia(a.inicio)}${hhmm(a.inicio)}–${fim}`;
}

async function obterRadar() {
  const j = await pedir('https://api.rainviewer.com/public/weather-maps.json');
  const u = j?.radar?.past?.at(-1);
  if (!u?.path) throw new Error('sem imagens');
  estado.radar = { host: j.host, path: u.path, time: u.time * 1000 };
}

// ═════════════ DESENHO ═════════════
function condicao(codigo: N, dia: boolean) {
  const c = codigo === null ? undefined : CONDICOES[codigo];
  if (!c) return { texto: '—', simbolo: '', cor: '#aab4c0' };
  const simbolo = dia ? c[1] : c[2];
  return { texto: c[0], simbolo, cor: c[3] ?? (dia ? '#f2c037' : simbolo === '☁' ? '#aab4c0' : '#c9d1da') };
}

function desenharRelogio() {
  const d = lisboa(Date.now());
  const t = new Intl.DateTimeFormat('pt-PT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  $('data').textContent = t.charAt(0).toUpperCase() + t.slice(1);
  $('hora').textContent = [d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()].map(p2).join(':');
}

const nivelUV = (v: number) => v < 3 ? 'baixo' : v < 6 ? 'moderado' : v < 8 ? 'elevado' : v < 11 ? 'muito elevado' : 'extremo';

/** Os mosaicos do quadro: [nome, valor, linha de baixo]. */
function mosaicosTempo(t: Detalhe): [string, string, string][] {
  const f = formato(t.fuso), agora = Date.now(), aqui = lisboa(agora, f), dia = Math.floor(+aqui / (24 * HORA));
  // meia-noite no fuso do local, acertada se a hora mudar nesse dia
  let inicio = agora - (+aqui % (24 * HORA)) - (agora % 1000);
  inicio += dia * 24 * HORA - +lisboa(inicio, f);
  const a = astros(t.sitio.lat, t.sitio.lon, inicio, agora);
  const hora = (ms: number | null) => {
    if (ms === null) return '—';
    const d = lisboa(ms, f);
    return `${Math.floor(+d / (24 * HORA)) > dia ? 'amanhã ' : ''}${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  };
  const com = (v: N, unidade: string, casas = 0) => (v === null ? '—' : `${num(v, casas)}${unidade}`);
  const limites = (e: Extremos, u: string) => (e.max === null || e.min === null ? '' : `máx. ${num(e.max)}${u} · mín. ${num(e.min)}${u}`);
  const vis = t.visibilidade;
  return [
    ['Sensação térmica', com(t.sensacao, '°'), ''],
    ['Humidade', com(t.humidade.agora, '%'), limites(t.humidade, '%')],
    ['Ponto de condensação', com(t.condensacao, '°'), ''],
    ['Probabilidade de chuva', com(t.probabilidade.agora, '%'), t.probabilidade.max === null ? '' : `máx. do dia ${num(t.probabilidade.max)}%`],
    ['Precipitação do dia', com(t.chuvaDia, ' mm', 1), `agora ${com(t.chuva, ' mm', 1)}`],
    ['Vento', `${t.dir === null || !t.vento ? '' : `<span class="text-sky-300">${paraOnde(t.dir)}</span> `}${com(t.vento, ' km/h')}`,
      `${t.dir === null || !t.vento ? '' : `de ${deOnde(t.dir)} · `}rajadas ${com(t.rajadas, '')}`],
    ['Pressão', com(t.pressao.agora, ' hPa'), limites(t.pressao, '')],
    ['Visibilidade', vis === null ? '—' : vis < 1000 ? `${num(vis)} m` : `${num(vis / 1000, vis < 10_000 ? 1 : 0)} km`, ''],
    ['Índice UV', com(t.uv.agora, ''), t.uv.agora === null ? '' : `${nivelUV(Math.round(t.uv.agora))} · máx. ${com(t.uv.max, '')}`],
    ['Sol', `<span class="text-amber-300">↑</span> ${hora(a.sol.nasce)}`, `<span class="text-amber-300">↓</span> ${hora(a.sol.poe)}`],
    ['Lua', `<span class="text-slate-300">↑</span> ${hora(a.lua.nasce)}`, `<span class="text-slate-300">↓</span> ${hora(a.lua.poe)}`],
    ['Fase da lua', `${a.fase.simbolo} ${num(a.fase.iluminada * 100)}%`, a.fase.nome],
  ];
}

function desenharTempo() {
  const l = estado.local, t = estado.detalhe, erro = estado.erro.detalhe;
  if (!l) {
    $('tempo').innerHTML = '<p class="text-slate-400">À procura da tua localização… Se o browser perguntar, autoriza o acesso, ou escolhe uma cidade.</p>';
    return;
  }
  let h = estado.nota ? `<p class="mb-3 text-sm text-orange-300">${esc(estado.nota)}</p>` : '';
  if (!LOCAIS.includes(l as Local)) h += `<p class="mb-3 text-sm text-slate-400">📍 ${esc(l.nome)}</p>`;
  if (!t) {
    h += `<p class="text-slate-400">${erro ? `Tempo indisponível (${esc(erro)}). Volta a tentar dentro de 1 minuto.` : 'A obter o tempo…'}</p>`;
  } else {
    const c = condicao(t.codigo, t.dia);
    h += `<div class="flex items-center gap-4">
        <span class="text-5xl leading-none" style="color:${c.cor}" aria-hidden="true">${c.simbolo}</span>
        <span class="text-6xl font-light leading-none">${num(t.temp!)}°</span>
        <div><div class="text-lg">${c.texto}</div><div class="text-slate-400">${parMaxMin(t.max, t.min)}</div></div>
      </div>
      <dl class="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-3">${mosaicosTempo(t).map(([nome, v, sub]) =>
        `<div class="rounded-lg bg-slate-950/60 px-3 py-2"><dt class="text-xs text-slate-400">${nome}</dt>
          <dd><span class="block text-lg tabular-nums">${v}</span><span class="block text-xs text-slate-400 tabular-nums">${sub}</span></dd></div>`).join('')}</dl>
      <p class="mt-2 text-xs text-slate-500">${erro ? 'Falhou, dados das' : 'Atualizado às'} ${hhmm(t.hora)}${
        t.fuso === 'Europe/Lisbon' ? '' : '. Sol e lua na hora local'}</p>`;
  }
  const av = avisosDe(l);
  h += '<h3 class="mt-5 text-sm font-semibold text-slate-300">Avisos do IPMA</h3>';
  if (!l.area) h += '<p class="mt-1 text-slate-400">O IPMA só tem avisos para Portugal.</p>';
  else if (!av) h += `<p class="mt-1 text-slate-400">${estado.erro.avisos ? `Avisos indisponíveis (${esc(estado.erro.avisos)}).` : 'A obter os avisos…'}</p>`;
  else if (!av.length) h += '<p class="mt-1 text-slate-400">Sem avisos até amanhã.</p>';
  else {
    h += av.map((a) => {
      const [fundo, letra, nome] = AVISO_CORES[a.nivel];
      return `<div class="mt-2"><span class="rounded px-1.5 py-0.5 text-sm font-bold" style="background:${fundo};color:${letra}">${nome}</span>
        <b>${esc(a.tipo)}</b> · ${janela(a)}${a.texto ? `<p class="text-sm text-slate-400">${esc(a.texto)}</p>` : ''}</div>`;
    }).join('');
  }
  $('tempo').innerHTML = h;
}

const parMaxMin = (max: N, min: N) => max === null || min === null ? vazio
  : `<span class="font-semibold text-orange-300">${num(max)}°</span> / <span class="font-semibold text-sky-300">${num(min)}°</span>`;

const etiqueta = (fundo: string, letra: string, texto: string, extra = '') =>
  `<span class="inline-block rounded px-1.5 font-semibold ${extra}" style="background:${fundo};color:${letra}">${texto}</span>`;

/** Temperatura com cor fixa por intervalo (do valor arredondado, como aparece). */
function celulaTemp(t: number) {
  const r = Math.round(t);
  const [fundo, letra] = r >= 15 && r <= 25 ? ['#22a33a', '#111']
    : r >= 5 && r <= 35 ? ['#e3c61e', '#111']
    : r >= 0 && r <= 40 ? ['#ef7d12', '#111'] : ['#c62828', '#fff'];
  return etiqueta(fundo, letra, `${num(t)}°`, 'min-w-11 text-center');
}

/** Escala entre os locais da tabela: verde = o mais baixo, vermelho = o mais alto. */
function escala(valores: N[]) {
  const v = valores.filter((x) => x !== null);
  const min = Math.min(...v), max = Math.max(...v);
  return (x: number, texto: string) => {
    const f = max > min ? (x - min) / (max - min) : 0;
    const fundo = `hsl(${Math.round(120 * (1 - f))},72%,${f > 0.25 && f < 0.75 ? 48 : 42}%)`;
    return etiqueta(fundo, f > 0.72 ? '#fff' : '#111', texto, 'min-w-20');
  };
}

function desenharLista() {
  const T = estado.tempo;
  $('info-lista').textContent = !T ? '' : `${estado.erro.tempo ? 'Falhou, dados das' : 'Atualizado às'} ${hhmm(T.hora)}`;
  if (!T) {
    $('lista').innerHTML = `<p class="text-slate-400">${estado.erro.tempo
      ? `Tempo indisponível (${esc(estado.erro.tempo)}). Volta a tentar dentro de 1 minuto.` : 'A obter o tempo…'}</p>`;
    return;
  }
  const chuva = escala(T.dados.map((t) => t.chuva)), vento = escala(T.dados.map((t) => t.vento));
  const fixa = 'sticky left-0 z-[1] bg-slate-900 pr-3 text-left';      // o nome fica à vista ao deslizar no telemóvel
  const th = 'px-2 py-1 text-right font-normal', td = 'px-2 py-1.5 text-right tabular-nums';
  let h = `<table class="w-full whitespace-nowrap text-[15px]"><thead class="text-xs text-slate-400"><tr>
    <th class="${fixa} py-1 font-normal">Cidade</th><th class="px-2 py-1 text-left font-normal">Estado</th>
    <th class="${th}">Temp.</th><th class="${th}">Precipitação</th><th class="${th}">Vento</th><th class="${th}">Rajadas</th>
    <th class="${th}">Chuva amanhã</th><th class="${th}">Temp. amanhã</th>
    <th class="hidden px-2 py-1 text-left font-normal md:table-cell">Avisos do IPMA</th></tr></thead>`;

  for (const regiao of REGIOES) {
    h += `<tbody><tr><th colspan="9" scope="rowgroup" class="pt-4 pb-1 text-left"><span class="sticky left-0 text-sm font-semibold text-sky-300">${regiao}</span></th></tr>`;
    LOCAIS.forEach((l, i) => {
      if (l.regiao !== regiao) return;
      const t = T.dados[i], c = condicao(t.codigo, t.dia), av = avisosDe(l), agora = Date.now();
      // o nome fica com a cor do aviso mais grave que está em vigor
      const nivel = (Object.keys(AVISO_CORES) as Nivel[]).find((n) => av?.some((a) => a.nivel === n && a.inicio <= agora));
      const cor = nivel ? ` style="background:${AVISO_CORES[nivel][0]};color:${AVISO_CORES[nivel][1]}"` : '';
      const etiquetas = (av ?? []).map((a) =>
        `<span title="${esc(a.texto)}" class="mr-1.5 inline-block rounded px-1.5 text-xs font-bold leading-5" style="background:${AVISO_CORES[a.nivel][0]};color:${AVISO_CORES[a.nivel][1]}">${esc(a.tipo)} ${janela(a)}</span>`).join('');
      h += `<tr class="border-t border-slate-800">
        <th scope="row" class="${fixa} py-1.5 font-medium"><a href="https://www.windy.com/?${l.lat},${l.lon},11" target="_blank" rel="noopener" class="rounded px-1 hover:underline"${cor}>${l.nome}</a></th>
        <td class="px-2 text-left" title="${c.texto}"><span class="inline-block w-6 text-center" style="color:${c.cor}" aria-hidden="true">${c.simbolo}</span><span class="sr-only lg:not-sr-only lg:whitespace-nowrap lg:text-sm">${c.texto}</span></td>
        <td class="${td}">${t.temp === null ? vazio : celulaTemp(t.temp)}</td>
        <td class="${td}">${t.chuva === null ? vazio : chuva(t.chuva, `${num(t.chuva, 1)} mm`)}</td>
        <td class="${td}">${t.vento === null ? vazio : vento(t.vento, `${t.dir !== null && t.vento >= 1 ? `${paraOnde(t.dir)} ` : ''}${num(t.vento)} km/h`)}</td>
        <td class="${td}">${t.rajadas === null ? vazio : `<span class="${t.rajadas >= 70 ? 'font-bold text-orange-300' : ''}">${num(t.rajadas)} km/h</span>`}</td>
        <td class="${td}">${t.chuvaDia[1] === null ? vazio : `<span class="${t.chuvaDia[1] > 0 ? 'font-semibold text-sky-300' : 'text-slate-400'}">${num(t.chuvaDia[1], 1)} mm</span>`}</td>
        <td class="${td}">${parMaxMin(t.max[1], t.min[1])}</td>
        <td class="hidden whitespace-normal px-2 md:table-cell">${av === null ? vazio : etiquetas || '<span class="text-sm text-slate-500">sem avisos</span>'}</td></tr>`;
      // no telemóvel os avisos vão numa linha própria, para não ficarem escondidos à direita
      if (etiquetas) h += `<tr class="md:hidden"><td colspan="8" class="pb-1.5"><div class="sticky left-0 w-[calc(100vw-4rem)] whitespace-normal px-1">${etiquetas}</div></td></tr>`;
    });
    h += '</tbody>';
  }
  h += '</table>';
  if (!estado.avisos && estado.erro.avisos) h += `<p class="mt-3 text-sm text-orange-300">Avisos do IPMA indisponíveis (${esc(estado.erro.avisos)}).</p>`;
  $('lista').innerHTML = h;
}

// ── radar: contornos do mapa + mosaicos do RainViewer + cidades ──
const CENTRO: [number, number] = [39.56, -7.855];
const LIMITES = [36.96, -9.52, 42.16, -6.19];      // sul, oeste, norte, este do continente

function mundo(lat: number, lon: number, z: number): [number, number] {
  const n = 256 * 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}

function desenharRadar() {
  const caixa = $('mapa'), w = caixa.clientWidth, h = caixa.clientHeight;
  if (w < 40 || h < 40) return;
  const [cx, cy] = mundo(...CENTRO, 0);
  let dx = 0, dy = 0;
  for (const [la, lo] of [[LIMITES[0], LIMITES[1]], [LIMITES[2], LIMITES[3]]]) {
    const [x, y] = mundo(la, lo, 0);
    dx = Math.max(dx, Math.abs(x - cx)); dy = Math.max(dy, Math.abs(y - cy));
  }
  const z = Math.log2(Math.min((w / 2 - 16) / dx, (h / 2 - 16) / dy)), k = 2 ** z;
  const x0 = cx * k - w / 2, y0 = cy * k - h / 2;
  const px = (la: number, lo: number) => { const [x, y] = mundo(la, lo, z); return [x - x0, y - y0]; };

  // cada anel vem comprimido: primeiro ponto + diferenças
  const poligono = (anel: number[], attrs: string) => {
    let x = 0, y = 0; const pts: string[] = [];
    for (let i = 0; i < anel.length; i += 2) {
      x += anel[i]; y += anel[i + 1];
      pts.push(px(mapa.bb[1] + y * mapa.q, mapa.bb[0] + x * mapa.q).map((v) => v.toFixed(1)).join(','));
    }
    return `<polygon points="${pts.join(' ')}" ${attrs}/>`;
  };
  const paises = mapa.paises as unknown as [string, number[][]][], distritos = mapa.distritos as unknown as [string, number[][]][];
  let fundo = '';
  for (const [nome, aneis] of paises) for (const a of aneis) fundo += poligono(a, `fill="${nome === 'PRT' ? '#273444' : '#1b2530'}" stroke="#5f7387"`);
  for (const [, aneis] of distritos) for (const a of aneis) fundo += poligono(a, 'fill="#273444" stroke="#43566a" stroke-width=".8"');
  for (const [nome, aneis] of paises) if (nome === 'PRT') for (const a of aneis) fundo += poligono(a, 'fill="none" stroke="#aabdd0" stroke-width="1.6"');

  let mosaicos = '';
  const r = estado.radar;
  if (r) {
    const zt = Math.min(7, Math.ceil(z)), lado = 256 * 2 ** (z - zt);      // o RainViewer só tem imagens até ao zoom 7
    for (let ty = Math.floor(y0 / lado); ty * lado < y0 + h; ty++) for (let tx = Math.floor(x0 / lado); tx * lado < x0 + w; tx++) {
      mosaicos += `<img src="${esc(`${r.host}${r.path}/256/${zt}/${tx}/${ty}/2/1_1.png`)}" alt="" onerror="this.remove()" class="absolute max-w-none opacity-90"
        style="left:${(tx * lado - x0).toFixed(1)}px;top:${(ty * lado - y0).toFixed(1)}px;width:${(lado + 0.6).toFixed(1)}px;height:${(lado + 0.6).toFixed(1)}px">`;
    }
  }

  let cidades = '';
  const ocupado: number[][] = [];
  const ordem: Sitio[] = [...(estado.local ? [estado.local] : []), ...LOCAIS.filter((l) => l !== estado.local)];      // a escolhida tem sempre lugar
  for (const l of ordem) {
    if (l.regiao !== 'Continente') continue;
    const escolhida = l === estado.local, nome = LOCAIS.includes(l as Local) ? l.nome : 'Aqui';
    const [x, y] = px(l.lat, l.lon), larg = nome.length * 6.2 + 8;
    const esq = x + larg + 10 > w ? x - larg - 4 : x + 6;
    const c = [Math.min(esq, x) - 3, y - 9, Math.max(esq + larg, x + 4), y + 6];
    cidades += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${escolhida ? 4.5 : 2}" fill="${escolhida ? '#ff5252' : '#fff'}" stroke="${escolhida ? '#fff' : '#000'}"/>`;
    if (ocupado.some((o) => c[2] >= o[0] && c[0] <= o[2] && c[3] >= o[1] && c[1] <= o[3])) continue;
    ocupado.push(c);
    cidades += `<text x="${esq.toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="#f1f3f5" stroke="#000" stroke-width="2.5" paint-order="stroke"${escolhida ? ' font-weight="700"' : ''}>${nome}</text>`;
  }

  const svg = (conteudo: string) => `<svg class="absolute inset-0 h-full w-full" viewBox="0 0 ${w} ${h}" font-size="11" aria-hidden="true">${conteudo}</svg>`;
  const legenda = r ? `Radar das ${hhmm(r.time)}` : estado.erro.radar ? `Radar indisponível (${esc(estado.erro.radar)})` : 'A carregar o radar…';
  caixa.innerHTML = `${svg(fundo)}${mosaicos}${svg(cidades)}
    <div class="absolute left-2 top-2 rounded bg-slate-950/70 px-2 py-0.5 text-sm font-semibold">${legenda}</div>`;
}

// ═════════════ ATUALIZAÇÃO ═════════════
// Cada tarefa corre de N em N minutos, só com a página à vista; se falhar, repete passado 1 minuto.
const tarefas = [
  { nome: 'detalhe', cada: 10 * MIN, obter: obterDetalhe, desenhar: desenharTempo, proxima: 0, aCorrer: false },
  { nome: 'tempo', cada: 10 * MIN, obter: obterTempo, desenhar: desenharLista, proxima: (estado.tempo?.hora ?? 0) + 10 * MIN, aCorrer: false },
  { nome: 'avisos', cada: 10 * MIN, obter: obterAvisos, desenhar: () => { desenharTempo(); desenharLista(); }, proxima: 0, aCorrer: false },
  { nome: 'radar', cada: 5 * MIN, obter: obterRadar, desenhar: desenharRadar, proxima: 0, aCorrer: false },
];
function atualizar() {
  if (document.hidden) return;
  for (const t of tarefas) {
    if (t.aCorrer || Date.now() < t.proxima) continue;
    t.aCorrer = true;
    t.obter()
      .then(() => { estado.erro[t.nome] = null; t.proxima = Date.now() + t.cada; })
      .catch((e: Error) => { estado.erro[t.nome] = e.message; t.proxima = Date.now() + MIN; })
      .finally(() => { t.aCorrer = false; t.desenhar(); });
  }
}

// ── local do quadro: a localização atual ou a cidade escolhida ──
const escolha = $<HTMLSelectElement>('escolha');
function mudarLocal(s: Sitio | null, nota = '') {
  Object.assign(estado, { local: s, nota, detalhe: null });
  estado.erro.detalhe = null;
  tarefas.find((t) => t.nome === 'detalhe')!.proxima = 0;
  desenharTempo(); desenharRadar(); atualizar();
}
function usarCidade(nome: string, nota = '') {
  escolha.value = nome;
  mudarLocal(LOCAIS.find((l) => l.nome === nome)!, nota);
}
function usarLocalizacao() {
  mudarLocal(null);
  const falhou = (porque: string) => { if (escolha.value === '') usarCidade('Lisboa', `${porque} A mostrar Lisboa.`); };
  if (!navigator.geolocation) return falhou('Este browser não dá a localização.');
  navigator.geolocation.getCurrentPosition(
    (p) => { if (escolha.value === '') mudarLocal(sitioAtual(p.coords.latitude, p.coords.longitude)); },      // '' = ainda não escolheu outra
    (e) => falhou(e.code === e.PERMISSION_DENIED ? 'Não autorizaste o acesso à localização.' : 'Não foi possível obter a localização.'),
    { timeout: 15_000, maximumAge: 10 * MIN },
  );
}
escolha.addEventListener('change', () => (escolha.value === '' ? usarLocalizacao() : usarCidade(escolha.value)));

escolha.value = '';      // alguns browsers repõem a última escolha ao recarregar
desenharRelogio(); desenharLista(); usarLocalizacao();
setInterval(desenharRelogio, 1000);
setInterval(() => { if (!document.hidden) { desenharTempo(); desenharLista(); } }, MIN);      // «até 22:00», «amanhã»…
new ResizeObserver(desenharRadar).observe($('mapa'));
atualizar();
setInterval(atualizar, 5000);
document.addEventListener('visibilitychange', atualizar);
