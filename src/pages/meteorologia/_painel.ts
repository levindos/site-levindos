// Painel de meteorologia: vai buscar os dados, guarda-os no browser e desenha a página.
import { AVISO_CORES, CONDICOES, LOCAIS, REGIOES, type Local, type Nivel } from './_dados';
import mapa from './_mapa.json';

const MIN = 60_000;
const HORA = 60 * MIN;
const URL_TEMPO =
  'https://api.open-meteo.com/v1/forecast' +
  `?latitude=${LOCAIS.map((l) => l.lat).join(',')}&longitude=${LOCAIS.map((l) => l.lon).join(',')}` +
  '&current=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl' +
  '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=2';

type N = number | null;
interface Tempo {
  temp: N; codigo: N; dia: boolean; chuva: N; vento: N; dir: N; rajadas: N; pressao: N;
  max: [N, N]; min: [N, N]; chuvaDia: [N, N];      // [hoje, amanhã]
}
interface Aviso { nivel: Nivel; tipo: string; inicio: number; fim: number; texto: string }
interface Guardado<T> { hora: number; dados: T }

const estado = {
  tempo: ler<Guardado<Tempo[]>>('tempo'),
  avisos: null as Guardado<Record<string, Aviso[]>> | null,
  radar: null as { host: string; path: string; time: number } | null,
  erro: {} as Record<string, string | null>,
  local: LOCAIS.find((l) => l.nome === ler<string>('local')) ?? LOCAIS.find((l) => l.nome === 'Lisboa')!,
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
const formatoLisboa = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric',
});
/** Data cujos campos UTC são os do relógio de Lisboa. Serve só para mostrar e comparar dias. */
function lisboa(ms: number) {
  const p = Object.fromEntries(formatoLisboa.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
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
      rajadas: valor(c.wind_gusts_10m), pressao: valor(c.pressure_msl),
      max: dois('temperature_2m_max'), min: dois('temperature_2m_min'), chuvaDia: dois('precipitation_sum'),
    };
  });
  estado.tempo = { hora: Date.now(), dados };
  gravar('tempo', estado.tempo);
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
function avisosDe(l: Local): Aviso[] | null {
  if (!estado.avisos) return null;
  const agora = Date.now(), hoje = diaDe(agora);
  return (estado.avisos.dados[l.area] ?? []).filter((a) => a.fim > agora && diaDe(a.inicio) - hoje < 2);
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

function desenharTempo() {
  const l = estado.local, t = estado.tempo?.dados[LOCAIS.indexOf(l)];
  $<HTMLSelectElement>('escolha').value = l.nome;
  let h = '';
  if (!t) {
    h = `<p class="text-slate-400">${estado.erro.tempo ? `Tempo indisponível (${esc(estado.erro.tempo)}).` : 'A obter o tempo…'}</p>`;
  } else {
    const c = condicao(t.codigo, t.dia);
    const linha = (nome: string, v: string) => `<dt class="text-slate-400">${nome}</dt><dd>${v}</dd>`;
    h = `<div class="flex items-center gap-4">
        <span class="text-5xl leading-none" style="color:${c.cor}" aria-hidden="true">${c.simbolo}</span>
        <span class="text-6xl font-light leading-none">${t.temp === null ? '—' : `${num(t.temp)}°`}</span>
        <div><div class="text-lg">${c.texto}</div><div class="text-slate-400">${maxMin(t, 0)}</div></div>
      </div>
      <dl class="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">`;
    if (t.chuva !== null) h += linha('Precipitação', `agora ${num(t.chuva, 1)} mm${t.chuvaDia[0] === null ? '' : ` · hoje ${num(t.chuvaDia[0], 1)} mm`}`);
    if (t.vento !== null) {
      h += linha('Vento', `${t.dir === null ? '' : `<span class="text-sky-300">${paraOnde(t.dir)}</span> de ${deOnde(t.dir)}, `}${num(t.vento)} km/h` +
        (t.rajadas === null ? '' : ` <span class="text-slate-400">· rajadas ${num(t.rajadas)} km/h</span>`));
    }
    if (t.pressao !== null) h += linha('Pressão', `${num(t.pressao)} hPa`);
    h += '</dl>';
  }
  const av = avisosDe(l);
  h += '<h3 class="mt-5 text-sm font-semibold text-slate-300">Avisos do IPMA</h3>';
  if (!av) h += `<p class="mt-1 text-slate-400">${estado.erro.avisos ? `Avisos indisponíveis (${esc(estado.erro.avisos)}).` : 'A obter os avisos…'}</p>`;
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

const maxMin = (t: Tempo, dia: 0 | 1) => t.max[dia] === null || t.min[dia] === null ? vazio
  : `<span class="font-semibold text-orange-300">${num(t.max[dia]!)}°</span> / <span class="font-semibold text-sky-300">${num(t.min[dia]!)}°</span>`;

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
        <td class="${td}">${maxMin(t, 1)}</td>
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
  const ordem = [estado.local, ...LOCAIS.filter((l) => l !== estado.local)];      // a escolhida tem sempre lugar
  for (const l of ordem) {
    if (l.regiao !== 'Continente') continue;
    const [x, y] = px(l.lat, l.lon), larg = l.nome.length * 6.2 + 8, escolhida = l === estado.local;
    const esq = x + larg + 10 > w ? x - larg - 4 : x + 6;
    const c = [Math.min(esq, x) - 3, y - 9, Math.max(esq + larg, x + 4), y + 6];
    cidades += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${escolhida ? 4.5 : 2}" fill="${escolhida ? '#ff5252' : '#fff'}" stroke="${escolhida ? '#fff' : '#000'}"/>`;
    if (ocupado.some((o) => c[2] >= o[0] && c[0] <= o[2] && c[3] >= o[1] && c[1] <= o[3])) continue;
    ocupado.push(c);
    cidades += `<text x="${esq.toFixed(1)}" y="${(y + 4).toFixed(1)}" fill="#f1f3f5" stroke="#000" stroke-width="2.5" paint-order="stroke"${escolhida ? ' font-weight="700"' : ''}>${l.nome}</text>`;
  }

  const svg = (conteudo: string) => `<svg class="absolute inset-0 h-full w-full" viewBox="0 0 ${w} ${h}" font-size="11" aria-hidden="true">${conteudo}</svg>`;
  const legenda = r ? `Radar das ${hhmm(r.time)}` : estado.erro.radar ? `Radar indisponível (${esc(estado.erro.radar)})` : 'A carregar o radar…';
  caixa.innerHTML = `${svg(fundo)}${mosaicos}${svg(cidades)}
    <div class="absolute left-2 top-2 rounded bg-slate-950/70 px-2 py-0.5 text-sm font-semibold">${legenda}</div>`;
}

// ═════════════ ATUALIZAÇÃO ═════════════
// Cada tarefa corre de N em N minutos, só com a página à vista; se falhar, repete passado 1 minuto.
const tarefas = [
  { nome: 'tempo', cada: 10 * MIN, obter: obterTempo, desenhar: () => { desenharTempo(); desenharLista(); }, proxima: (estado.tempo?.hora ?? 0) + 10 * MIN, aCorrer: false },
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

$('escolha').addEventListener('change', (ev) => {
  estado.local = LOCAIS.find((l) => l.nome === (ev.target as HTMLSelectElement).value)!;
  gravar('local', estado.local.nome);
  desenharTempo(); desenharRadar();
});

desenharRelogio(); desenharTempo(); desenharLista(); desenharRadar();
setInterval(desenharRelogio, 1000);
setInterval(() => { if (!document.hidden) { desenharTempo(); desenharLista(); } }, MIN);      // «até 22:00», «amanhã»…
new ResizeObserver(desenharRadar).observe($('mapa'));
atualizar();
setInterval(atualizar, 5000);
document.addEventListener('visibilitychange', atualizar);
