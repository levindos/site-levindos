// Mapa de atrasos no início da página: um ponto por aeroporto, com a cor da situação de agora.
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import type { Atraso, Limitacao, RespostaAtrasos } from './_api-atrasos';
import mundo from './_mundo.json';

const MIN = 60_000, PREVISTO = 180 * MIN;      // avisa até 3 horas antes
const LISTA = 8;                               // linhas da lista antes de «mostrar todos»

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const caixa = $('mapa-atrasos'), info = $('atrasos-info'), lista = $('atrasos-lista'), mais = $('atrasos-mais');

const fHora = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });
const fDia = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'numeric' });
const paises = new Intl.DisplayNames(['pt-PT'], { type: 'region' });
const quando = (t: number) => (fDia.format(t) === fDia.format(Date.now()) ? fHora.format(t) : `${fHora.format(t)} de ${fDia.format(t)}`);
const duracao = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}`);
const intervalo = (a: number, b: number) => (b < 60 ? `${a} a ${b} min` : `${duracao(a)} a ${duracao(b)}`);

// ── situação de cada aeroporto ──
type Nivel = 0 | 1 | 2 | 3 | 4;                // sem dados, verde, amarelo, laranja, vermelho
const CORES = ['#64748b', '#22c55e', '#facc15', '#fb923c', '#ef4444'];
const ESTADO_EUA = ['', '', 'Atraso ligeiro ou previsto', 'Atraso moderado', 'Atraso grande'];
interface Local { icao: string; iata: string; nome: string; terra: string; pais: string; lat: number; lon: number; sempre: boolean }
interface Estado { nivel: Nivel; resumo: string; linhas: string[]; marca: string }

const LOCAIS: Local[] = (mundo as [string, string, string, string, string, number, number, number][])
  .map(([icao, iata, nome, terra, pais, lat, lon, g]) => ({ icao, iata, nome, terra, pais, lat, lon, sempre: !!g }));
const FORA = new Set(['UGSS', 'LCEN']);        // na zona, mas sem dados na Eurocontrol
const naEuropa = (l: Local) => /^(E|L[A-UW-Z]|GC|GE|GM|UD|UG|BK)/.test(l.icao) && !FORA.has(l.icao);
const nosEua = (l: Local) => /^(K|PA|PH|TJ)/.test(l.icao);

const MOTIVOS: [RegExp, string][] = [
  [/ATC Ind Action/i, 'greve ou protesto dos controladores'], [/Ind Action/i, 'greve'],
  [/ATC Staffing|staffing/i, 'falta de controladores'], [/ATC Capacity/i, 'tráfego a mais para o controlo aéreo'],
  [/Aerodrome Capacity/i, 'capacidade do aeroporto'], [/ATC Equipment|equipment/i, 'equipamento do controlo aéreo'],
  [/Aerodrome Services/i, 'serviços do aeroporto'], [/Airspace Management/i, 'gestão do espaço aéreo'],
  [/ATC Routeings/i, 'rotas'], [/Environmental/i, 'ruído ou ambiente'], [/Special Event/i, 'evento especial'],
  [/Accident/i, 'acidente ou incidente'], [/fog|low visib|^visib/i, 'nevoeiro ou pouca visibilidade'],
  [/thunder|tstm/i, 'trovoada'], [/snow|ice|icing/i, 'neve ou gelo'], [/wind/i, 'vento'], [/ceiling/i, 'nuvens baixas'], [/rain/i, 'chuva'],
  [/runway|rwy/i, 'pista condicionada'], [/vol|metering|MIT\b|MINIT/i, 'tráfego a mais'], [/weather|^wx/i, 'meteorologia'],
];
const motivo = (s: string) => MOTIVOS.find(([r]) => r.test(s))?.[1] ?? '';
const porque = (m: string) => (m ? ` Motivo: ${m}.` : '');

function deEuropa(l: Limitacao[], agora: number): Estado {
  const uteis = l.filter((x) => x.ate > agora), ativas = uteis.filter((x) => x.de <= agora);
  const linhas = uteis.map((x) => {
    const m = x.motivo === 'Weather' ? motivo(x.nota) || 'meteorologia' : motivo(x.motivo);
    return `${x.de <= agora ? `Limitação nas ${x.sentido} até às ${quando(x.ate)}` : `Limitação prevista nas ${x.sentido}, das ${quando(x.de)} às ${quando(x.ate)}`}.${porque(m)}`;
  });
  if (ativas.length) return { nivel: 3, resumo: 'Tráfego limitado: atrasos prováveis', linhas, marca: `até às ${quando(Math.max(...ativas.map((x) => x.ate)))}` };
  if (uteis.some((x) => x.de - agora <= PREVISTO)) return { nivel: 2, resumo: 'Limitação prevista em breve', linhas, marca: `a partir das ${quando(uteis[0].de)}` };
  return { nivel: 1, resumo: 'Sem limitações agora', linhas, marca: '' };
}

function deEua(l: Atraso[], agora: number): Estado {
  let nivel: Nivel = 1, resumo = 'Sem atrasos gerais comunicados', marca = '';
  const linhas: string[] = [];
  for (const x of l) {
    if (x.ate !== null && x.ate <= agora) continue;
    const futuro = x.de !== null && x.de > agora, fim = x.ate ? ` até às ${quando(x.ate)}` : '';
    let n: Nivel, r: string, m: string;
    if (x.tipo === 'fecho') [n, r, m] = [4, 'Aeroporto fechado', 'fechado'];
    else if (x.tipo === 'paragem') [n, r, m] = [4, 'Voos para cá retidos na origem', 'voos retidos'];
    else {
      n = x.minutos === null ? 2 : x.minutos >= 60 ? 4 : x.minutos >= 30 ? 3 : 2;
      m = x.minutos === null ? 'com atraso' : x.de === null && x.maximo ? intervalo(x.minutos, x.maximo) : duracao(x.minutos);
      r = `Atraso nas ${x.sentido}: ${m}`;
    }
    const maximo = x.tipo === 'atraso' && x.de !== null && x.maximo ? ` em média, ${duracao(x.maximo)} no máximo` : '';
    if (futuro) {
      linhas.push(`Previsto a partir das ${quando(x.de!)}.${porque(motivo(x.motivo))}`);
      if (x.de! - agora > PREVISTO) continue;
      [n, m] = [2, `a partir das ${quando(x.de!)}`];
      r = `Previsto: ${r[0].toLowerCase()}${r.slice(1)}`;
    } else linhas.push(`${r}${maximo}${maximo && fim ? ',' : ''}${fim}.${porque(motivo(x.motivo))}`);
    if (n > nivel) [nivel, resumo, marca] = [n, r, m];
  }
  return { nivel, resumo, linhas, marca };
}

// ── mapa ──
const EUROPA = L.latLngBounds([35, -11], [60, 30]);
const toque = matchMedia('(pointer: coarse)').matches;
const mapa = L.map(caixa, {
  zoomSnap: 0.5, minZoom: 0.5, maxZoom: 11, worldCopyJump: true, preferCanvas: true, scrollWheelZoom: false,
  maxBounds: [[-75, -1000], [84, 1000]], maxBoundsViscosity: 1, attributionControl: false, zoomControl: false,
}).fitBounds(EUROPA);
L.control.zoom({ zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(mapa);
L.control.attribution({ prefix: false }).addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>').addTo(mapa);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { className: 'mosaico-escuro', maxZoom: 11 }).addTo(mapa);
// A roda do rato só faz zoom depois de um clique no mapa, para não prender quem está a descer a página.
mapa.on('click', () => mapa.scrollWheelZoom.enable());
caixa.addEventListener('mouseleave', () => mapa.scrollWheelZoom.disable());

$('ver-europa').onclick = () => { mapa.fitBounds(EUROPA, { animate: false }); };
$('ver-mundo').onclick = () => { mapa.fitBounds([[-50, -165], [72, 178]], { animate: false }); };

const tela = L.canvas({ padding: 0.3, tolerance: toque ? 10 : 4 });
const pontos = new Map<string, L.CircleMarker>();
const estados = new Map<string, Estado>();
let dados: RespostaAtrasos | null = null, falhou = false, todos = false;

const el = (tag: string, classe: string, ...filhos: (string | Node)[]) => {
  const e = document.createElement(tag);
  e.className = classe;
  e.append(...filhos);
  return e;
};

const vazio = (l: Local) => !naEuropa(l) && !nosEua(l) ? 'Sem fonte pública de atrasos para este aeroporto.'
  : dados || falhou ? 'A fonte não respondeu; tenta daqui a pouco.' : 'A carregar…';

function balao(l: Local) {
  const e = estados.get(l.icao);
  const lugar = [l.terra && !l.nome.includes(l.terra) ? l.terra : '', paises.of(l.pais) ?? ''].filter(Boolean).join(', ');
  const c = el('div', 'grid gap-1 text-sm',
    el('strong', 'text-base', l.nome), el('span', 'text-slate-400', [`${l.iata} / ${l.icao}`, lugar].filter(Boolean).join(' · ')));
  if (e) {
    const cor = el('span', 'mr-1.5 inline-block size-2.5 rounded-full');
    cor.style.background = CORES[e.nivel];
    c.append(el('span', 'font-semibold', cor, nosEua(l) && e.nivel > 1 && e.resumo.startsWith('Atraso') ? ESTADO_EUA[e.nivel] : e.resumo), ...e.linhas.map((t) => el('span', '', t)));
  } else c.append(el('span', '', vazio(l)));
  if (document.getElementById(l.icao)?.classList.contains('ficha')) {
    const a = el('a', '', 'Ver a ficha do aeroporto') as HTMLAnchorElement;
    a.href = `#${l.icao}`;
    c.append(a);
  }
  return c;
}

const raioBase = () => (mapa.getZoom() < 3 ? 2.5 : mapa.getZoom() < 5 ? 4 : 6);
function estilo(l: Local): L.CircleMarkerOptions {
  const n = estados.get(l.icao)?.nivel ?? 0, alerta = n > 1;
  return {
    radius: raioBase() * (alerta ? 1.8 : n ? 1 : 0.8), color: '#020617', weight: alerta ? 1.5 : 1,
    fillColor: CORES[n], fillOpacity: n ? 1 : 0.7,
  };
}

const locaisPorIcao = new Map(LOCAIS.map((l) => [l.icao, l]));

function avaliar() {
  estados.clear();
  if (!dados) return;
  const agora = Date.now();
  const porIcao = agrupar(dados.europa?.lista ?? [], (x) => x.icao);
  const porIata = agrupar(dados.eua?.lista ?? [], (x) => x.iata);
  const conhecidos = new Set<string>();
  for (const l of locaisPorIcao.values()) {
    if (dados.europa && naEuropa(l)) estados.set(l.icao, deEuropa(porIcao.get(l.icao) ?? [], agora));
    if (dados.eua && nosEua(l)) {
      estados.set(l.icao, deEua(porIata.get(l.iata) ?? [], agora));
      conhecidos.add(l.iata);
    }
  }
  // aeroportos americanos mais pequenos, que só aparecem quando a FAA fala deles
  for (const [iata, x] of porIata) if (!conhecidos.has(iata)) {
    const l: Local = { icao: `K${iata}`, iata, nome: x[0].nome, terra: '', pais: 'US', lat: x[0].lat, lon: x[0].lon, sempre: false };
    locaisPorIcao.set(l.icao, l);
    estados.set(l.icao, deEua(x, agora));
  }
}
function agrupar<T>(l: T[], chave: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of l) m.set(chave(x), [...(m.get(chave(x)) ?? []), x]);
  return m;
}

function desenhar() {
  avaliar();
  const visiveis = [...locaisPorIcao.values()].filter((l) => l.sempre || (estados.get(l.icao)?.nivel ?? 0) > 1);
  const ids = new Set(visiveis.map((l) => l.icao));
  for (const [icao, p] of pontos) if (!ids.has(icao)) { p.remove(); pontos.delete(icao); }
  // os mais graves por último, para ficarem por cima
  visiveis.sort((a, b) => (estados.get(a.icao)?.nivel ?? 0) - (estados.get(b.icao)?.nivel ?? 0));
  for (const l of visiveis) {
    let p = pontos.get(l.icao);
    if (!p) {
      p = L.circleMarker([l.lat, l.lon], { renderer: tela }).bindPopup(() => balao(l), { maxWidth: 260 }).addTo(mapa);
      if (!toque) p.bindTooltip(`${l.nome} (${l.iata})`);
      pontos.set(l.icao, p);
    }
    p.setStyle(estilo(l)).setRadius(estilo(l).radius!);
    p.bringToFront();
    if (p.isPopupOpen()) p.getPopup()!.update();
  }
  desenharLista();
}

function desenharLista() {
  const maus = [...locaisPorIcao.values()].filter((l) => (estados.get(l.icao)?.nivel ?? 0) > 1)
    // primeiro a Europa, que é o que o mapa mostra ao abrir; depois a gravidade
    .sort((a, b) => Number(naEuropa(b)) - Number(naEuropa(a)) || estados.get(b.icao)!.nivel - estados.get(a.icao)!.nivel || a.nome.localeCompare(b.nome, 'pt'));
  lista.replaceChildren(...maus.slice(0, todos ? undefined : LISTA).map((l) => {
    const e = estados.get(l.icao)!, cor = el('span', 'mt-1.5 size-2.5 shrink-0 rounded-full');
    cor.style.background = CORES[e.nivel];
    const b = el('button', 'flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-slate-800', cor,
      el('span', 'min-w-0', el('span', 'block', l.nome, ' ', el('span', 'text-sm text-slate-400', nosEua(l) ? `${l.iata} · EUA` : l.iata)),
        el('span', 'block text-sm text-slate-400', e.nivel === 3 && naEuropa(l) ? `Tráfego limitado ${e.marca}` : naEuropa(l) ? `Limitação ${e.marca}` : e.resumo)));
    b.onclick = () => {
      caixa.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      mapa.setView([l.lat, l.lon], Math.max(6, mapa.getZoom()), { animate: false });
      pontos.get(l.icao)?.openPopup();
    };
    return el('li', '', b);
  }));
  mais.hidden = maus.length <= LISTA;
  mais.textContent = todos ? 'Mostrar menos' : `Mostrar os ${maus.length}`;
  $('atrasos-nenhum').hidden = !dados || maus.length > 0;

  const faltam = dados ? [!dados.europa && 'Europa', !dados.eua && 'Estados Unidos'].filter(Boolean) : [];
  const hora = Math.min(...[dados?.europa?.hora, dados?.eua?.hora].filter((x) => x !== undefined));
  info.textContent = !dados ? (falhou ? 'Não foi possível carregar os atrasos.' : 'A carregar os atrasos…')
    : `Dados das ${fHora.format(hora)}.${faltam.length ? ` Sem resposta da fonte: ${faltam.join(' e ')}.` : ''}`;
}

mais.onclick = () => { todos = !todos; desenharLista(); };
mapa.on('zoomend', () => { for (const [icao, p] of pontos) p.setRadius(estilo(locaisPorIcao.get(icao)!).radius!); });

async function carregar() {
  try {
    const r = await fetch('/api/atrasos', { signal: AbortSignal.timeout(40_000) });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    dados = await r.json();
    falhou = false;
  } catch {
    falhou = true;
    // ao fim de uma hora sem resposta, os pontos deixam de ter cor
    const h = Math.max(dados?.europa?.hora ?? 0, dados?.eua?.hora ?? 0);
    if (Date.now() - h > 60 * MIN) dados = null;
  }
  desenhar();
}

desenhar();
void carregar();
setInterval(() => { if (!document.hidden) void carregar(); }, 5 * MIN);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void carregar(); });
