// Painel de proteção civil: vai buscar os dados e desenha a página.
import {
  CATEGORIAS, DISTRITOS, ESTADOS, ESTADOS_FECHADOS, LISTA_CONCELHOS, PERIGO, categoria, chave, type Categoria,
} from './_dados';
import { dentro, desenharMapa, px } from './_mapa';

const MIN = 60_000;
const HORA = 60 * MIN;
const PARADO = 30 * MIN;         // dados da ANEPC mais antigos do que isto: aviso no topo
const ESCONDER = 6 * HORA;       // mais antigos do que isto: a lista não aparece
const URL_ANEPC = 'https://services-eu1.arcgis.com/VlrHb7fn5ewYhX6y/arcgis/rest/services/OcorrenciasSite/FeatureServer/0/query' +
  '?where=1%3D1&outFields=*&returnGeometry=false&orderByFields=ID_oc&resultRecordCount=1000&f=json';
const IPMA = 'https://api.ipma.pt/open-data';

interface Ocorrencia {
  id: string; natureza: string; cat: Categoria; estado: string; cores: [string, string]; fase: number;
  freguesia: string; concelho: string; distrito: string;
  lat: number | null; lon: number | null; inicio: number | null;
  op: number; terr: number; aer: number; procura: string; dist?: number;
}
interface Sismo { hora: number; mag: number; regiao: string; prof: number | null; sentido: string }

const estado = {
  ocorrencias: null as { lista: Ocorrencia[]; hora: number; dados: number | null } | null,
  perigo: null as { data: string; classes: Record<string, { classe: number; lat: number; lon: number }> }[] | null,
  sismos: null as Sismo[] | null,
  erro: {} as Record<string, string | null>,
  aqui: null as { lat: number; lon: number } | null,
};

// ── utilitários ──
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const milhares = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const plural = (n: number, um: string, varios: string) => `${milhares(n)}\u00a0${n === 1 ? um : varios}`;
const limpo = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(url: string) {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(25_000), cache: 'no-store' });
  } catch {
    throw new Error('a fonte não respondeu');
  }
  if (!r.ok) throw new Error(`erro ${r.status}`);
  try { return await r.json(); } catch { throw new Error('resposta inválida'); }
}

const fmtHora = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' });      // 2026-12-28
/** «14:05», «ontem 14:05» ou «05/02 14:05», na hora de Lisboa. */
function quando(ms: number) {
  const dia = fmtDia.format(ms), hora = fmtHora.format(ms);
  if (dia === fmtDia.format(Date.now())) return hora;
  if (dia === fmtDia.format(Date.now() - 24 * HORA)) return `ontem ${hora}`;
  const [a, m, d] = dia.split('-');
  return `${d}/${m}${a === fmtDia.format(Date.now()).slice(0, 4) ? '' : `/${a}`} ${hora}`;
}

/** «VILA NOVA DE GAIA» → «Vila Nova de Gaia»; o que já tem minúsculas fica como está. */
function tituloPT(s: unknown) {
  const t = limpo(s);
  if (!t || t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/\p{L}+/gu, (p, i) =>
    i && /^(de|da|do|das|dos|e|a|à|o|em|na|no|nas|nos)$/.test(p) ? p : p[0].toUpperCase() + p.slice(1));
}

function distanciaKm(la1: number, lo1: number, la2: number, lo2: number) {
  const r = Math.PI / 180, a = Math.sin(((la2 - la1) * r) / 2) ** 2 +
    Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// ═════════════ DADOS ═════════════
const CONCELHO_POR_NOME = new Map(LISTA_CONCELHOS.map((c) => [chave(c.nome), c]));

async function obterOcorrencias() {
  // A ANEPC refaz a camada a cada atualização e, durante uns segundos, ela fica vazia:
  // uma resposta sem nada volta a ser pedida antes de ser aceite.
  let brutos = await pedirCamada();
  for (let i = 0; !brutos.length && i < 2; i++) { await esperar(10_000); brutos = await pedirCamada(); }
  if (!brutos.length && (estado.ocorrencias?.lista.length ?? 0) >= 5) throw new Error('a ANEPC respondeu sem dados');

  const lista = new Map<string, Ocorrencia>();
  let dados: number | null = null;
  for (const a of brutos) {
    const o = ler(a);
    if (!o || lista.has(o.id)) continue;
    lista.set(o.id, o);
    const d = Number(a.DataDosDados);
    if (d > 1e11 && d > (dados ?? 0)) dados = d;
  }
  estado.ocorrencias = { lista: [...lista.values()], hora: Date.now(), dados };
}

async function pedirCamada() {
  const tudo: Record<string, unknown>[] = [];
  for (let pagina = 0; pagina < 10; pagina++) {
    const j = await pedir(`${URL_ANEPC}&resultOffset=${tudo.length}`);
    if (j?.error) throw new Error('a ANEPC deu erro');
    if (!Array.isArray(j?.features)) throw new Error('resposta inválida');
    for (const f of j.features) if (f?.attributes) tudo.push(f.attributes);
    if (!j.exceededTransferLimit || !j.features.length) break;
  }
  return tudo;
}

function ler(a: Record<string, unknown>): Ocorrencia | null {
  const id = limpo(a.Numero), textoEstado = limpo(a.EstadoOcorrencia || a.EstadoAgrupado), k = chave(textoEstado);
  if (!id || ESTADOS_FECHADOS.includes(k)) return null;
  const e = ESTADOS[k] ?? [textoEstado || 'Sem estado', '#5a6270', '#ffffff', 5];
  let natureza = limpo(a.Natureza).replace(/^\d+\s*-\s*/, '') || 'Ocorrência';
  const cat = categoria(Number(a.CodNatureza), natureza);
  if (cat === 'fogo' && !chave(natureza).includes('incend')) natureza = `Incêndio · ${natureza}`;
  const c = CONCELHO_POR_NOME.get(chave(a.Concelho));
  const concelho = c?.nome ?? tituloPT(a.Concelho), distrito = c?.distrito ?? '';
  let freguesia = tituloPT(a.Freguesia || a.Localidade).replace(/^(união das freguesias de|uf) /i, '');
  if (chave(freguesia) === chave(concelho)) freguesia = '';
  const lat = Number(a.Latitude), lon = Number(a.Longitude), noPais = dentro(lat, lon);
  const inteiro = (v: unknown) => Math.max(0, Math.trunc(Number(v)) || 0);
  const inicio = Number(a.DataOcorrencia);
  return {
    id, natureza, cat, estado: e[0], cores: [e[1], e[2]], fase: e[3], freguesia, concelho, distrito,
    lat: noPais ? lat : null, lon: noPais ? lon : null, inicio: inicio > 1e11 ? inicio : null,
    op: inteiro(a.Operacionais), terr: inteiro(a.MeiosTerrestres), aer: inteiro(a.MeiosAereos),
    procura: chave([natureza, freguesia, limpo(a.Localidade), concelho, distrito].join(' ')),
  };
}

async function obterPerigo() {
  const dias = await Promise.all([0, 1].map((d) => pedir(`${IPMA}/forecast/meteorology/rcm/rcm-d${d}.json`)));
  estado.perigo = dias.map((j) => {
    if (!j?.local) throw new Error('resposta inválida');
    const classes: Record<string, { classe: number; lat: number; lon: number }> = {};
    for (const [dico, l] of Object.entries<any>(j.local)) {
      if (PERIGO[l?.data?.rcm]) classes[dico] = { classe: l.data.rcm, lat: Number(l.latitude), lon: Number(l.longitude) };
    }
    return { data: String(j.dataPrev), classes };
  });
}

async function obterSismos() {
  const areas = await Promise.all([7, 3].map((a) => pedir(`${IPMA}/observation/seismic/${a}.json`)));      // 7 = continente e Madeira, 3 = Açores
  const vistos = new Map<string, Sismo>();
  for (const s of areas.flatMap((j) => j?.data ?? [])) {
    const mag = Number(s.magnitud), hora = Date.parse(`${s.time}Z`);
    if (isNaN(hora) || !(mag > -9)) continue;      // -99 = sem magnitude
    const sentido = s.sensed ? [s.degree && `intensidade ${s.degree}`, s.local].filter(Boolean).join(', ') || 'sim' : '';
    vistos.set(`${s.time}|${s.lat}|${s.lon}`, {
      hora, mag, regiao: limpo(s.obsRegion), prof: s.depth === null ? null : Number(s.depth), sentido,
    });
  }
  estado.sismos = [...vistos.values()].filter((s) => s.mag >= 2 || s.sentido).sort((a, b) => b.hora - a.hora);
}

// ═════════════ DESENHO ═════════════
const parado = () => {
  const d = estado.ocorrencias?.dados;
  return d ? Date.now() - d : 0;
};
/** As ocorrências a mostrar; null enquanto não há dados ou se estiverem parados há horas. */
const atuais = () => (estado.ocorrencias && parado() < ESCONDER ? estado.ocorrencias.lista : null);

function semDados(nome: string, oQue: string) {
  const erro = estado.erro[nome];
  return `<p class="text-slate-400">${erro ? `Indisponível (${esc(erro)}). Volta a tentar dentro de 1 minuto.` : `A obter ${oQue}…`}</p>`;
}
const semOcorrencias = () => (estado.ocorrencias
  ? '<p class="text-slate-400">Sem dados atuais da ANEPC.</p>' : semDados('ocorrencias', 'as ocorrências'));

const ligacaoFogos = (o: Ocorrencia) => `https://fogos.pt/pt/fogo/${encodeURIComponent(o.id)}/detalhe`;
const lugar = (o: Ocorrencia) => {
  const l = [o.freguesia, o.concelho].filter(Boolean).join(', ');
  return o.distrito && o.distrito !== o.concelho ? `${l} (${o.distrito})` : l || 'local por indicar';
};
const meios = (o: Ocorrencia) => [
  o.op && plural(o.op, 'operacional', 'operacionais'), o.terr && plural(o.terr, 'veículo', 'veículos'),
  o.aer && plural(o.aer, 'meio aéreo', 'meios aéreos'),
].filter(Boolean).join(' · ');

const linha = (o: Ocorrencia) => `<li class="border-t border-slate-800 first:border-t-0">
  <a href="${ligacaoFogos(o)}" target="_blank" rel="noopener" class="block rounded-lg px-2 py-2.5 hover:bg-slate-800">
    <span class="flex items-start justify-between gap-3">
      <span class="font-semibold"><span class="mr-1.5 inline-block size-2.5 rounded-full" style="background:${CATEGORIAS[o.cat][1]}"></span>${esc(o.natureza)}</span>
      <span class="shrink-0 rounded px-1.5 text-xs font-bold leading-5" style="background:${o.cores[0]};color:${o.cores[1]}">${esc(o.estado)}</span>
    </span>
    <span class="block text-slate-300">${esc(lugar(o))}${o.dist === undefined ? '' : ` · <span class="text-sky-300">${Math.round(o.dist)} km</span>`}</span>
    <span class="block text-sm text-slate-400">${[o.inicio && `desde ${quando(o.inicio)}`, meios(o)].filter(Boolean).join(' · ')}</span>
  </a></li>`;

const porMeios = (a: Ocorrencia, b: Ocorrencia) =>
  Number(a.fase > 1) - Number(b.fase > 1) || b.op - a.op || b.terr + b.aer - a.terr - a.aer || (b.inicio ?? 0) - (a.inicio ?? 0);

function filtradas(lista: Ocorrencia[]) {
  const ordem = $<HTMLSelectElement>('ordem').value, distrito = $<HTMLSelectElement>('distrito').value;
  const tipo = $<HTMLSelectElement>('tipo').value, palavras = chave($<HTMLInputElement>('procura').value).split(' ');
  const { aqui } = estado;
  const l = lista
    .filter((o) => (!distrito || o.distrito === distrito) && (!tipo || o.cat === tipo) && palavras.every((p) => o.procura.includes(p)))
    .map((o) => (ordem === 'perto' && aqui && o.lat !== null && o.lon !== null ? { ...o, dist: distanciaKm(aqui.lat, aqui.lon, o.lat, o.lon) } : o));
  if (ordem === 'meios') return l.sort(porMeios);
  if (ordem === 'perto' && aqui) return l.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity) || 0);
  return l.sort((a, b) => (b.inicio ?? 0) - (a.inicio ?? 0));
}

function desenharLista() {
  const lista = atuais();
  $('conta').textContent = '';
  if (!lista) { $('lista').innerHTML = semOcorrencias(); return; }
  const l = filtradas(lista);
  $('conta').textContent = l.length === lista.length ? String(l.length) : `${l.length} de ${lista.length}`;
  $('lista').innerHTML = l.length ? `<ul>${l.map(linha).join('')}</ul>`
    : `<p class="text-slate-400">${lista.length ? 'Nenhuma ocorrência com estes filtros.' : 'Sem ocorrências neste momento.'}</p>`;
}

function desenharOcorrencias() {
  const O = estado.ocorrencias, lista = atuais();
  const aviso = O && parado() > PARADO
    ? `Os dados da ANEPC não são atualizados desde ${quando(O.dados!)}.${lista ? '' : ' As ocorrências voltam a aparecer quando forem.'}` : '';
  $('aviso').textContent = aviso;
  $('aviso').classList.toggle('hidden', !aviso);
  $('info').textContent = !O ? '' : estado.erro.ocorrencias
    ? `A última atualização falhou (${estado.erro.ocorrencias}). Dados das ${quando(O.dados ?? O.hora)}` : `Dados da ANEPC das ${quando(O.dados ?? O.hora)}`;

  const soma = (k: 'op' | 'terr' | 'aer') => (lista ?? []).reduce((s, o) => s + o[k], 0);
  const fogos = (lista ?? []).filter((o) => o.cat === 'rural' || o.cat === 'fogo');
  const numeros: [string, number][] = [
    ['Ocorrências', lista?.length ?? 0], ['No terreno', (lista ?? []).filter((o) => o.fase === 0).length], ['Incêndios', fogos.length],
    ['Operacionais', soma('op')], ['Veículos', soma('terr')], ['Meios aéreos', soma('aer')],
  ];
  $('resumo').innerHTML = numeros.map(([nome, n]) =>
    `<div class="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3"><dt class="text-sm text-slate-400">${nome}</dt>
      <dd class="text-3xl tabular-nums">${lista ? milhares(n) : '—'}</dd></div>`).join('');

  desenharLista();

  // incêndios: primeiro os rurais (os que o Fogos.pt mostra), depois os outros
  $('fogos').innerHTML = !lista ? semOcorrencias() : (['rural', 'fogo'] as const).map((cat) => {
    const l = fogos.filter((o) => o.cat === cat).sort(porMeios);
    return `<h3 class="mt-3 font-semibold first:mt-0">${CATEGORIAS[cat][0]} <span class="font-normal text-slate-400">${l.length}</span></h3>` +
      (l.length ? `<ul>${l.map(linha).join('')}</ul>` : '<p class="text-slate-400">Nenhum neste momento.</p>');
  }).join('');

  // mapa: as maiores por baixo, para não taparem as pequenas
  const pontos = (lista ?? []).filter((o) => o.lat !== null).sort((a, b) => b.op - a.op).map((o) => {
    const [x, y] = px(o.lat!, o.lon!), r = 4 + Math.min(9, Math.sqrt(o.op) / 1.6);
    return `<a href="${ligacaoFogos(o)}" target="_blank" rel="noopener"><title>${esc(`${o.natureza}, ${lugar(o)}. ${o.estado}. ${meios(o)}`)}</title>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${CATEGORIAS[o.cat][1]}" fill-opacity="${o.fase > 1 ? 0.5 : 0.95}" stroke="#0b1622"/></a>`;
  }).join('');
  $('mapa').innerHTML = desenharMapa(pontos, 'Mapa das ocorrências em Portugal continental');

  $('distritos').innerHTML = !lista ? semOcorrencias() : DISTRITOS.map((d) => {
    const l = lista.filter((o) => o.distrito === d), op = l.reduce((s, o) => s + o.op, 0);
    return `<button type="button" data-distrito="${d}" class="rounded-lg bg-slate-950/60 px-3 py-2 text-left hover:bg-slate-800">
      <span class="flex justify-between gap-2"><span>${d}</span><b class="tabular-nums">${l.length}</b></span>
      <span class="block text-xs text-slate-400">${plural(op, 'operacional', 'operacionais')}</span></button>`;
  }).join('');
}

function desenharPerigo() {
  const P = estado.perigo, dia = P?.[Number($<HTMLSelectElement>('dia').value)];
  if (!P || !dia) { $('perigo').innerHTML = semDados('perigo', 'o perigo de incêndio'); return; }
  const todos = LISTA_CONCELHOS.flatMap((c) => (dia.classes[c.dico] ? [{ ...c, ...dia.classes[c.dico] }] : []));
  const pontos = [...todos].sort((a, b) => a.classe - b.classe).map((c) => {
    const [x, y] = px(c.lat, c.lon);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${PERIGO[c.classe][1]}" stroke="#0b1622"><title>${esc(c.nome)}: ${PERIGO[c.classe][0]}</title></circle>`;
  }).join('');
  const [, m, d] = dia.data.split('-');
  $('perigo').innerHTML = `<p class="mb-3 text-sm text-slate-400">Previsão do IPMA para ${esc(d)}/${esc(m)}, por concelho.</p>
    ${desenharMapa(pontos, 'Mapa do perigo de incêndio rural por concelho')}
    <ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">${Object.entries(PERIGO).map(([k, [nome, cor]]) =>
      `<li class="flex items-center gap-1.5"><span class="size-2.5 rounded-full" style="background:${cor}"></span>${nome}
        <b class="tabular-nums">${todos.filter((c) => c.classe === Number(k)).length}</b></li>`).join('')}</ul>`;

  const [distrito, nome] = $<HTMLSelectElement>('concelho').value.split('|');
  const c = LISTA_CONCELHOS.find((x) => x.distrito === distrito && x.nome === nome);
  $('perigo-concelho').innerHTML = !c ? '' : ['Hoje', 'Amanhã'].map((t, i) => {
    const p = PERIGO[P[i]?.classes[c.dico]?.classe];
    return `${t}: ${p ? `<span class="rounded px-1.5 font-semibold" style="background:${p[1]};color:${p[2]}">${p[0]}</span>` : 'sem dados'}`;
  }).join(' &nbsp; ');
}

function desenharSismos() {
  const S = estado.sismos;
  if (!S) { $('sismos').innerHTML = semDados('sismos', 'os sismos'); return; }
  const item = (s: Sismo) => `<li class="flex items-start gap-3 border-t border-slate-800 py-2 first:border-t-0">
    <span class="w-10 shrink-0 text-xl tabular-nums ${s.mag >= 4 ? 'text-red-400' : s.mag >= 3 ? 'text-orange-300' : ''}">${s.mag.toFixed(1).replace('.', ',')}</span>
    <span class="min-w-0"><span class="block">${esc(s.regiao)}</span><span class="block text-sm text-slate-400">${quando(s.hora)}${
      s.prof === null || isNaN(s.prof) ? '' : ` · ${s.prof} km de profundidade`}</span>${
      s.sentido ? `<span class="block text-sm text-orange-300">Sentido: ${esc(s.sentido)}</span>` : ''}</span></li>`;
  const ultimos = S.slice(0, 8), sentidos = S.filter((s) => s.sentido && !ultimos.includes(s)).slice(0, 3);
  $('sismos').innerHTML = `<p class="text-sm text-slate-400">Magnitude 2 ou mais, ou sentidos pela população, nos últimos 30 dias.</p>
    ${S.length ? `<ul class="mt-2">${ultimos.map(item).join('')}</ul>` : '<p class="mt-2">Nenhum.</p>'}
    ${sentidos.length ? `<h3 class="mt-3 font-semibold">Sentidos antes destes</h3><ul>${sentidos.map(item).join('')}</ul>` : ''}`;
}

// ═════════════ ATUALIZAÇÃO ═════════════
// Cada tarefa corre de N em N minutos, só com a página à vista; se falhar, repete passado 1 minuto.
const tarefas = [
  { nome: 'ocorrencias', cada: 3 * MIN, obter: obterOcorrencias, desenhar: desenharOcorrencias, proxima: 0, aCorrer: false },
  { nome: 'perigo', cada: 60 * MIN, obter: obterPerigo, desenhar: desenharPerigo, proxima: 0, aCorrer: false },
  { nome: 'sismos', cada: 10 * MIN, obter: obterSismos, desenhar: desenharSismos, proxima: 0, aCorrer: false },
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

// ── filtros ──
function notaLocal(texto: string) {
  $('nota-local').textContent = texto;
  $('nota-local').classList.toggle('hidden', !texto);
}
$('procura').addEventListener('input', desenharLista);
$('distrito').addEventListener('change', desenharLista);
$('tipo').addEventListener('change', desenharLista);
$('ordem').addEventListener('change', () => {
  notaLocal('');
  desenharLista();
  if ($<HTMLSelectElement>('ordem').value !== 'perto' || estado.aqui) return;
  // a localização só é pedida quando se escolhe esta ordem, e não sai do browser
  const falhou = () => { $<HTMLSelectElement>('ordem').value = 'recentes'; notaLocal('Não foi possível obter a tua localização.'); desenharLista(); };
  if (!navigator.geolocation) return falhou();
  notaLocal('À procura da tua localização…');
  navigator.geolocation.getCurrentPosition(
    (p) => { estado.aqui = { lat: p.coords.latitude, lon: p.coords.longitude }; notaLocal(''); desenharLista(); },
    falhou, { timeout: 15_000, maximumAge: 10 * MIN });
});
$('distritos').addEventListener('click', (e) => {
  const d = (e.target as HTMLElement).closest<HTMLElement>('[data-distrito]')?.dataset.distrito;
  if (!d) return;
  $<HTMLSelectElement>('distrito').value = d;
  desenharLista();
  $('distrito').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('dia').addEventListener('change', desenharPerigo);
$('concelho').addEventListener('change', desenharPerigo);

desenharOcorrencias(); desenharPerigo(); desenharSismos();
atualizar();
setInterval(atualizar, 5000);
document.addEventListener('visibilitychange', atualizar);
