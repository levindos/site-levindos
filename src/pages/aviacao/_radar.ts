// Radar: aviões à volta do visitante, sobre um mapa do OpenStreetMap escurecido.
import type { Aviao, RespostaAvioes } from './_api-avioes';
import { $, el, hora, lado, localizacao, metros, milhares, pedir, trajeto, type Ponto } from './_util';

const LADO = 1000;                 // unidades do SVG
const CADA = 10_000;               // intervalo entre pedidos
const VELHO = 60;                  // segundos sem posição a partir dos quais o avião sai do mapa
const EMERGENCIAS: Record<string, string> = { '7500': 'interferência ilícita', '7600': 'falha de rádio', '7700': 'emergência' };
const NAO_AVIOES = new Set(['TWR', 'GND', 'SERV']);      // torres e veículos de pista também transmitem
const LISTA = 12;                  // linhas da lista antes de «mostrar todos»

const svg = $<SVGSVGElement>('radar'), mosaico = $('mosaico'), raioEl = $<HTMLSelectElement>('raio');
const info = $('radar-info'), ficha = $('radar-ficha'), lista = $('radar-lista'), mais = $('radar-mais');

let centro: Ponto | null = null, nota = '';
let raio = Number(localStorage.getItem('aviacao_raio')) || 100;
let avioes: (Aviao & { km: number; rumoDaqui: number })[] = [], recebido = 0, fonte = '', erro = false;
let escolhido = '', todos = false, pedidoN = 0;
if (![...raioEl.options].some((o) => Number(o.value) === raio)) raio = 100;
raioEl.value = String(raio);

// ── projeção de Mercator, a mesma dos mosaicos ──
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
/** Unidades do SVG por volta inteira ao mundo, para o raio caber exatamente em meio quadro. */
const escala = () => (LADO / 2 / raio) * 40_075 * Math.cos((centro!.lat * Math.PI) / 180);
function posicao(p: Ponto): [number, number] {
  const dx = ((mx(p.lon) - mx(centro!.lon) + 1.5) % 1) - 0.5;
  return [LADO / 2 + dx * escala(), LADO / 2 + (my(p.lat) - my(centro!.lat)) * escala()];
}

function desenharMapa() {
  const pontos = mosaico.clientWidth || 500, mundo = (escala() * pontos) / LADO;
  const z = Math.max(2, Math.min(12, Math.round(Math.log2(mundo / 256)))), n = 2 ** z, t = mundo / n;
  const cx = mx(centro!.lon) * n, cy = my(centro!.lat) * n, m = pontos / 2 / t;
  const imagens: Node[] = [];
  for (let x = Math.floor(cx - m); x <= Math.floor(cx + m); x++) for (let y = Math.max(0, Math.floor(cy - m)); y <= Math.min(n - 1, Math.floor(cy + m)); y++) {
    const i = new Image();
    i.alt = '';
    i.src = `https://tile.openstreetmap.org/${z}/${((x % n) + n) % n}/${y}.png`;
    i.style.cssText = `position:absolute;max-width:none;width:${t + 0.5}px;height:${t + 0.5}px;left:${pontos / 2 + (x - cx) * t}px;top:${pontos / 2 + (y - cy) * t}px`;
    imagens.push(i);
  }
  mosaico.replaceChildren(...imagens);

  const aneis = [1, 2, 3, 4].map((i) => `<circle cx="500" cy="500" r="${i * 125}" />`).join('');
  const km = [1, 2, 3, 4].map((i) => `<text x="506" y="${500 - i * 125 + 24}">${String((raio * i) / 4).replace('.', ',')} km</text>`).join('');
  $<SVGGElement>('grelha').innerHTML = `<g fill="none" stroke="#34d399" stroke-opacity=".45" stroke-width="1.5">${aneis}<path d="M500 0V1000M0 500H1000" stroke-opacity=".25"/></g>`
    + `<g fill="#a7f3d0" font-size="20" stroke="#020617" stroke-width="4" paint-order="stroke">${km}</g>`
    + '<circle cx="500" cy="500" r="8" fill="#38bdf8" stroke="#fff" stroke-width="3"/>';
}

/** Posição estimada agora: a última conhecida, mais o que andou desde então. */
function estimar(a: Aviao): Ponto {
  if (a.solo || a.nos === null || a.rumo === null) return a;
  const s = Math.min(VELHO, a.idade + (Date.now() - recebido) / 1000), km = (a.nos * 1.852 * s) / 3600, r = (a.rumo * Math.PI) / 180;
  return { lat: a.lat + (km * Math.cos(r)) / 111.2, lon: a.lon + (km * Math.sin(r)) / (111.3 * Math.cos((a.lat * Math.PI) / 180)) };
}

const nome = (a: Aviao) => a.voo || a.matricula || a.hex.toUpperCase();
const altitude = (a: Aviao) => (a.solo ? 'no solo' : a.pes === null ? 'altitude desconhecida' : `${metros(a.pes)} m`);
const sentido = (a: Aviao) => (a.solo || a.subida === null || Math.abs(a.subida) < 250 ? '' : a.subida > 0 ? ' ↑' : ' ↓');

const NS = 'http://www.w3.org/2000/svg';
const marcas = new Map<string, SVGGElement>();

// ── eco: cada avião acende quando a linha de varrimento passa por ele e vai esmorecendo até à volta seguinte ──
const varrimento = $('varrimento');
const ecos = new Map<string, { clarao: Animation; brilho: Animation }>();
function criarEco(g: SVGGElement) {
  const tempo = { duration: 6000, iterations: Infinity };      // a mesma volta de #varrimento, no CSS da página
  return {
    clarao: g.children[1].animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], tempo),
    brilho: g.children[2].animate([{ opacity: 1, fill: '#dcfce7' }, { opacity: 1, fill: '#4ade80', offset: 0.15 }, { opacity: 0.5, fill: '#4ade80' }], tempo),
  };
}
/** Acerta o eco com a linha: começa no instante em que ela aponta para (x, y). */
function acertarEco(hex: string, g: SVGGElement, x: number, y: number, fixo: boolean) {
  const inicio = varrimento.getAnimations()[0]?.startTime;
  let eco = ecos.get(hex);
  if (typeof inicio !== 'number') {      // sem linha (menos movimento) não há eco
    eco?.clarao.cancel(); eco?.brilho.cancel();
    return;
  }
  if (!eco) ecos.set(hex, eco = criarEco(g));
  const volta = (Math.atan2(x - LADO / 2, LADO / 2 - y) / (2 * Math.PI) + 1) % 1;
  eco.clarao.startTime = inicio + (volta - 1) * 6000;
  if (fixo) eco.brilho.cancel(); else eco.brilho.startTime = eco.clarao.startTime;
}

function desenharAvioes() {
  if (!centro) return;
  const vistos = new Set<string>(), camada = $<SVGGElement>('avioes');
  const rotulos = avioes.length <= 25;
  for (const a of avioes) {
    vistos.add(a.hex);
    let g = marcas.get(a.hex);
    if (!g) {
      g = document.createElementNS(NS, 'g');
      g.style.cursor = 'pointer';
      g.innerHTML = '<circle r="26" fill="transparent"/><circle r="44" fill="url(#clarao)" opacity="0" pointer-events="none"/><path stroke="#020617" stroke-width="2" d="M0-20 3-13V-5L19 5V9L3 4V13L8 17V20L0 18-8 20V17L-3 13V4L-19 9V5L-3-5V-13Z"/><text y="38" text-anchor="middle" font-size="20" fill="#bbf7d0" stroke="#020617" stroke-width="4" paint-order="stroke"></text>';
      g.addEventListener('click', () => escolher(a.hex));
      marcas.set(a.hex, g);
      camada.append(g);
    }
    const [x, y] = posicao(estimar(a)), ativo = a.hex === escolhido, alerta = !!EMERGENCIAS[a.squawk];
    g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const forma = g.children[2] as SVGPathElement;
    forma.setAttribute('transform', `rotate(${a.rumo ?? 0}) scale(${ativo ? 1.5 : a.solo ? 0.7 : 1.1})`);
    forma.setAttribute('fill', alerta ? '#f87171' : ativo ? '#38bdf8' : '#4ade80');
    g.children[3].textContent = ativo || (rotulos && !a.solo) ? nome(a) : '';
    acertarEco(a.hex, g, x, y, ativo || alerta);      // o escolhido e os alertas nunca esmorecem
  }
  for (const [hex, g] of marcas) if (!vistos.has(hex)) {
    ecos.get(hex)?.clarao.cancel(); ecos.get(hex)?.brilho.cancel(); ecos.delete(hex);
    g.remove(); marcas.delete(hex);
  }
}

function desenharFicha() {
  const a = avioes.find((x) => x.hex === escolhido);
  ficha.hidden = !a;
  if (!a) return;
  const linhas: [string, string | Node][] = [
    ['Avião', [a.descricao, a.tipo && `(${a.tipo})`].filter(Boolean).join(' ') || 'desconhecido'],
    ['Matrícula', a.matricula || 'desconhecida'],
    ['Altitude', a.solo || a.pes === null ? altitude(a) : `${metros(a.pes)} m (${milhares(a.pes)} pés)`],
    ['Velocidade', a.nos === null ? 'desconhecida' : `${milhares(a.nos * 1.852)} km/h`],
    ['Rumo', a.rumo === null ? 'desconhecido' : `${Math.round(a.rumo)}°, para ${lado(a.rumo)}`],
    ['Daqui', `${milhares(a.km)} km a ${lado(a.rumoDaqui)}`],
  ];
  if (sentido(a)) linhas.splice(3, 0, ['Vertical', `${a.subida! > 0 ? 'a subir' : 'a descer'} ${Math.abs(a.subida! * 0.00508).toFixed(0)} m/s`]);
  if (EMERGENCIAS[a.squawk]) linhas.unshift(['Alerta', `código ${a.squawk}: ${EMERGENCIAS[a.squawk]}`]);
  const dl = el('dl', 'mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3');
  for (const [k, v] of linhas) dl.append(el('div', 'min-w-0', el('dt', 'text-xs text-slate-400', k), el('dd', 'break-words', v)));
  const fechar = el('button', 'rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-800', '✕');
  fechar.setAttribute('aria-label', 'Fechar a ficha do avião');
  fechar.onclick = () => escolher('');
  // Se o modelo estiver na lista em baixo, liga à ficha dele.
  const modelo = a.tipo && document.querySelector<HTMLElement>(`[data-icao~="${CSS.escape(a.tipo)}"]`);
  const partes: Node[] = [el('div', 'flex items-center justify-between', el('h3', 'text-lg font-semibold', nome(a)), fechar), dl];
  if (modelo) {
    const l = el('a', 'mt-3 inline-block text-sm text-sky-300 hover:underline', `Ver as características: ${modelo.dataset.nome}`) as HTMLAnchorElement;
    l.href = `#${modelo.id}`;
    partes.push(l);
  }
  ficha.replaceChildren(...partes);
}

function desenharLista() {
  lista.replaceChildren(...avioes.slice(0, todos ? undefined : LISTA).map((a) => {
    const b = el('button', `flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-800 ${a.hex === escolhido ? 'bg-slate-800' : ''}`,
      el('span', 'w-20 shrink-0 font-semibold', nome(a)),
      el('span', 'w-12 shrink-0 text-sm text-slate-400', a.tipo),
      el('span', 'min-w-0 flex-1 text-sm', altitude(a) + sentido(a)),
      el('span', 'shrink-0 text-sm tabular-nums text-slate-400', `${milhares(a.km)} km`));
    b.onclick = () => escolher(a.hex);
    return el('li', '', b);
  }));
  mais.hidden = avioes.length <= LISTA;
  mais.textContent = todos ? 'Mostrar menos' : `Mostrar os ${avioes.length}`;
}

function desenharInfo() {
  const n = avioes.length;
  info.textContent = [
    erro ? (recebido ? `Sem resposta; aviões das ${hora(recebido)}.` : 'As redes de recetores não responderam.')
      : recebido ? `${n === 1 ? '1 avião' : `${n} aviões`} a menos de ${raio} km, às ${hora(recebido)}.` : 'A procurar aviões…',
    nota,
  ].filter(Boolean).join(' ');
  $('radar-fonte').textContent = fonte;
}

function escolher(hex: string) {
  escolhido = hex;
  desenharAvioes(); desenharFicha(); desenharLista();
}

async function atualizar() {
  if (!centro || document.hidden) return;
  const n = ++pedidoN, r = raio;
  try {
    const j = await pedir<RespostaAvioes>(`/api/avioes?lat=${centro.lat.toFixed(1)}&lon=${centro.lon.toFixed(1)}&raio=${r}`);
    if (n !== pedidoN) return;      // entretanto mudou o raio
    recebido = Date.now(); fonte = j.fonte; erro = false;
    const atraso = Math.max(0, Math.min(VELHO, (Date.now() - j.hora) / 1000));
    avioes = j.avioes.map((a) => { const t = trajeto(centro!, a); return { ...a, idade: a.idade + atraso, km: t.km, rumoDaqui: t.rumo }; })
      .filter((a) => a.km <= r && a.idade <= VELHO && !NAO_AVIOES.has(a.tipo))
      .sort((a, b) => Number(a.solo) - Number(b.solo) || a.km - b.km)      // no solo, só depois dos que voam;
  } catch {
    if (n !== pedidoN) return;
    erro = true;
    if (Date.now() - recebido > VELHO * 1000) avioes = [];
  }
  desenharAvioes(); desenharFicha(); desenharLista(); desenharInfo();
}

raioEl.onchange = () => {
  raio = Number(raioEl.value);
  try { localStorage.setItem('aviacao_raio', String(raio)); } catch { /* sem armazenamento */ }
  avioes = avioes.filter((a) => a.km <= raio);
  if (centro) { desenharMapa(); desenharAvioes(); }
  void atualizar();
};
mais.onclick = () => { todos = !todos; desenharLista(); };
document.addEventListener('visibilitychange', () => void atualizar());
let largura = 0;
new ResizeObserver(() => { if (centro && mosaico.clientWidth !== largura) { largura = mosaico.clientWidth; desenharMapa(); } }).observe(mosaico);

void localizacao.then((l) => {
  centro = { lat: l.lat, lon: l.lon };
  if (l.motivo) nota = `${l.motivo} Radar centrado em Lisboa.`;
  largura = mosaico.clientWidth;
  desenharMapa(); desenharInfo();
  void atualizar();
  setInterval(() => void atualizar(), CADA);
  setInterval(() => { if (!document.hidden) desenharAvioes(); }, 1000);
});
