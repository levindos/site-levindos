// Radar: objetos no espaço à volta do visitante, sobre um mapa. Cada um está desenhado no ponto da Terra que tem por baixo, com o rasto por onde veio.
import { alturaSol, carregar, detalhe, estacoes, iluminado, instante, observador, olhar, passagens, type Satelite, type Visto } from './_satelites';
import { $, dec, distanciaKm, el, hora, lado, localizacao, milhares, pares, type Ponto } from './_util';

const GRUPOS: Record<string, { cor: string; fontes: string[]; nome: string }> = {
  estacoes: { cor: '#fbbf24', fontes: ['stations'], nome: 'estação espacial ou nave' },
  brilhantes: { cor: '#4ade80', fontes: ['visual'], nome: 'objeto brilhante' },
  navegacao: { cor: '#38bdf8', fontes: ['gnss'], nome: 'satélite de navegação' },
  ciencia: { cor: '#2dd4bf', fontes: ['weather', 'science'], nome: 'satélite de meteorologia ou ciência' },
  recentes: { cor: '#f472b6', fontes: ['last-30-days'], nome: 'lançado há menos de 30 dias' },
  starlink: { cor: '#c4b5fd', fontes: ['starlink'], nome: 'satélite de internet Starlink' },
  detritos: { cor: '#f87171', fontes: ['fengyun-1c-debris', 'cosmos-2251-debris', 'iridium-33-debris'], nome: 'detrito' },
};
const LISTA = 8;
interface Eco { s: Satelite; v: Visto; km: number; olhoNu: boolean }

const tela = $<HTMLCanvasElement>('ceu'), c = tela.getContext('2d')!;
const mosaico = $('ceu-mapa'), raioEl = $<HTMLSelectElement>('ceu-raio');
const info = $('ceu-info'), ficha = $('ceu-ficha'), lista = $('ceu-lista'), mais = $('ceu-mais');
const botoes = [...document.querySelectorAll<HTMLButtonElement>('[data-grupo]')];

let onde: Ponto | null = null, nota = '';
const porGrupo = new Map<string, Satelite[]>();
const ativos = new Set<string>();
const falhas = new Set<string>(), aCarregar = new Set<string>();
let ecos: Eco[] = [], escolhido: Satelite | null = null, proxima = '', todos = false, aVista = true;
let raio = Number(localStorage.getItem('espaco_raio')) || 2000;
if (![...raioEl.options].some((o) => Number(o.value) === raio)) raio = 2000;
raioEl.value = String(raio);
const rastos = new Map<string, { ate: number; pontos: Ponto[] }>();

try { for (const g of JSON.parse(localStorage.getItem('espaco_grupos') ?? 'null') ?? []) if (GRUPOS[g]) ativos.add(g); } catch { /* sem armazenamento */ }
if (!ativos.size) ['estacoes', 'brilhantes', 'navegacao', 'ciencia', 'recentes'].forEach((g) => ativos.add(g));

const tipo = (s: Satelite) => (/ R\/B/.test(s.nome) ? 'corpo de foguetão' : / DEB\b/.test(s.nome) ? 'detrito' : GRUPOS[s.grupo].nome);
const nome = (s: Satelite) => (s.id === '25544' ? 'Estação Espacial (ISS)' : s.id === '48274' ? 'Estação chinesa (Tiangong)' : s.id === '20580' ? 'Telescópio Hubble' : s.nome);

// ── projeção de Mercator, a mesma dos mosaicos ──
const RAD = Math.PI / 180, T = 6371;
const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * RAD); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
/** Contorno, no mapa, dos pontos a `km` do visitante. A grandes distâncias não é um círculo: o mapa estica para norte. */
function circulo(km: number): Ponto[] {
  const f = onde!.lat * RAD, d = km / T;
  return Array.from({ length: 73 }, (_, i) => {
    const a = i * 5 * RAD, lat = Math.asin(Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(a));
    return { lat: lat / RAD, lon: onde!.lon + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(f), Math.cos(d) - Math.sin(f) * Math.sin(lat)) / RAD };
  });
}
/** Enquadramento: centro (em voltas ao mundo) e pontos do ecrã por volta, para o raio escolhido caber à justa. */
let vista = { x: 0, y: 0, mundo: 1 };
function enquadrar() {
  const b = circulo(raio), xs = b.map((p) => mx(p.lon)), ys = b.map((p) => my(p.lat));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  vista = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, mundo: (tela.clientWidth - 16) / Math.max(x1 - x0, y1 - y0) };
}
function ponto(p: Ponto): [number, number] {
  const dx = ((((mx(p.lon) - vista.x + 0.5) % 1) + 1) % 1) - 0.5;
  return [dx * vista.mundo, (my(p.lat) - vista.y) * vista.mundo];
}
function desenharMapa() {
  if (!onde || !tela.clientWidth) return;
  enquadrar();
  const meio = tela.clientWidth / 2, z = Math.max(1, Math.min(10, Math.round(Math.log2(vista.mundo / 256)))), n = 2 ** z, t = vista.mundo / n;
  const cx = vista.x * n, cy = vista.y * n, m = meio / t, imagens: Node[] = [];
  for (let x = Math.floor(cx - m); x <= Math.floor(cx + m); x++) for (let y = Math.max(0, Math.floor(cy - m)); y <= Math.min(n - 1, Math.floor(cy + m)); y++) {
    const i = new Image();
    i.alt = '';
    i.src = `https://tile.openstreetmap.org/${z}/${((x % n) + n) % n}/${y}.png`;
    i.style.cssText = `position:absolute;max-width:none;width:${t + 0.5}px;height:${t + 0.5}px;left:${meio + (x - cx) * t}px;top:${meio + (y - cy) * t}px`;
    imagens.push(i);
  }
  mosaico.replaceChildren(...imagens);
}

/** Procura, em todos os grupos ligados, os que estão agora dentro do raio. */
function calcular() {
  if (!onde) return;
  const t = instante(Date.now()), o = observador(onde), noite = alturaSol(t, o) < -6, vistos = new Set<string>();
  ecos = [];
  for (const [g, sats] of porGrupo) if (ativos.has(g)) for (const s of sats) {
    if (vistos.has(s.id)) continue;      // o mesmo objeto pode vir em mais de um grupo
    vistos.add(s.id);
    const a = olhar(s, t, o);
    if (!a) continue;
    const v = detalhe(s, t, o)!, km = distanciaKm(onde, v);
    if (km > raio) continue;
    const brilha = g === 'estacoes' ? s.id === '25544' || s.id === '48274' : g === 'brilhantes';
    ecos.push({ s, v, km, olhoNu: noite && brilha && v.alt > 10 && iluminado(a.eci, t) });
  }
  ecos.sort((a, b) => Number(b.olhoNu) - Number(a.olhoNu) || a.km - b.km);      // primeiro os que se veem
  for (const id of rastos.keys()) if (!vistos.has(id)) rastos.delete(id);
}

/** Minutos que o ponto por baixo do objeto demora, mais ou menos, a andar um raio; no máximo uma hora. Com muitos objetos o rasto encurta, para se perceber o mapa. */
const duracao = (s: Satelite) => Math.min(60, (raio / 40_075) * s.minutos) * (ecos.length > 60 && s !== escolhido ? 0.2 : 1);
function caminho(s: Satelite, de: number, ate: number, passos: number) {
  const o = observador(onde!), l: Ponto[] = [];
  for (let i = 0; i <= passos; i++) { const v = detalhe(s, instante(de + ((ate - de) * i) / passos), o); if (v) l.push(v); }
  return l;
}
function rasto(s: Satelite, agora: number) {
  let r = rastos.get(s.id);
  if (!r || agora - r.ate > 5000) rastos.set(s.id, r = { ate: agora, pontos: caminho(s, agora - duracao(s) * 60_000, agora, ecos.length > 400 ? 6 : 16) });
  return r.pontos;
}

function linha(pontos: Ponto[]) {
  c.beginPath();
  let antes = NaN;
  for (const p of pontos) { const [x, y] = ponto(p); if (Math.abs(x - antes) < vista.mundo / 2) c.lineTo(x, y); else c.moveTo(x, y); antes = x; }
}
function desenhar() {
  if (!onde) return;
  const lado = tela.clientWidth, dpr = Math.min(2, devicePixelRatio || 1), agora = Date.now(), t = instante(agora), o = observador(onde);
  if (tela.width !== Math.round(lado * dpr)) tela.width = tela.height = Math.round(lado * dpr);
  c.setTransform(dpr, 0, 0, dpr, (lado / 2) * dpr, (lado / 2) * dpr);
  c.clearRect(-lado, -lado, lado * 2, lado * 2);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';

  for (const f of [0.25, 0.5, 0.75, 1]) {
    const b = circulo(raio * f), [x, y] = ponto(b[36]);      // o ponto mais a sul, para a legenda
    c.strokeStyle = `rgb(125 211 252 / ${f === 1 ? 0.6 : 0.25})`; c.lineWidth = 1;
    linha(b); c.stroke();
    const l = `${milhares(raio * f)} km`;
    c.font = '11px system-ui, sans-serif'; c.strokeStyle = '#020617'; c.lineWidth = 3; c.fillStyle = '#bae6fd';
    c.strokeText(l, x, y - 9); c.fillText(l, x, y - 9);
  }
  const [cx, cy] = ponto(onde);
  c.fillStyle = '#38bdf8'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath(); c.arc(cx, cy, 5, 0, 7); c.fill(); c.stroke();

  const muitos = ecos.length > 60;
  const lugares = ecos.map((e) => ({ e, v: detalhe(e.s, t, o) ?? e.v }));
  for (const { e, v } of lugares) {
    const l = [...rasto(e.s, agora), v], sel = e.s === escolhido, [x0, y0] = ponto(l[0]), [x1, y1] = ponto(v);
    // O rasto vai desaparecendo para trás.
    const g = c.createLinearGradient(x0, y0, x1, y1), cor = GRUPOS[e.s.grupo].cor;
    g.addColorStop(0, `${cor}00`); g.addColorStop(1, `${cor}${sel ? 'ff' : muitos ? '80' : 'cc'}`);
    c.strokeStyle = g; c.lineWidth = sel ? 3 : muitos ? 1 : 2;
    linha(l); c.stroke();
    if (sel) {
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.setLineDash([3, 5]);
      linha(caminho(e.s, agora, agora + duracao(e.s) * 90_000, 24)); c.stroke(); c.setLineDash([]);
    }
  }
  for (const { e, v } of lugares) {
    const [x, y] = ponto(v), sel = e.s === escolhido, raioP = sel ? 6 : e.s.grupo === 'estacoes' ? 5 : muitos ? 2.5 : 4;
    c.fillStyle = GRUPOS[e.s.grupo].cor; c.strokeStyle = '#020617'; c.lineWidth = 1;
    c.beginPath(); c.arc(x, y, raioP, 0, 7); c.fill(); c.stroke();
    if (e.olhoNu || sel) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, raioP + 3, 0, 7); c.stroke(); }
    if (sel || ecos.length <= 15 || e.s.id === '25544' || e.s.id === '48274') {
      const l = sel ? nome(e.s) : e.s.id === '25544' ? 'ISS' : e.s.id === '48274' ? 'Tiangong' : e.s.nome.replace(/ \(.*/, '');
      c.font = `${sel ? 600 : 400} 11px system-ui, sans-serif`; c.strokeStyle = '#020617'; c.lineWidth = 3; c.fillStyle = '#fff';
      const meia = c.measureText(l).width / 2, lx = Math.max(-lado / 2 + meia + 2, Math.min(lado / 2 - meia - 2, x)), ly = y > lado / 2 - 24 ? y - 15 : y + 15;
      c.strokeText(l, lx, ly); c.fillText(l, lx, ly);
    }
  }
}

function escolher(s: Satelite | null) {
  escolhido = s; proxima = '';
  if (s) rastos.delete(s.id);
  if (s && onde) {
    const agora = Date.now();
    const [p] = passagens(s, onde, agora, s.minutos > 300 ? 30 : 24, 0, 1);
    proxima = !p ? 'não passa nas próximas 24 h' : p.inicio <= agora
      ? p.fim - agora > 23 * 3.6e6 ? 'sempre acima do horizonte' : `sai do teu céu às ${hora(p.fim)}, a ${lado(p.azFim)}`
      : `volta ao teu céu às ${hora(p.inicio)}, a ${lado(p.azInicio)}`;
  }
  textos(); desenhar();
}

function textos() {
  if (!onde) return;
  const n = ecos.length, olhoNu = ecos.filter((e) => e.olhoNu).length;
  const pede = [...ativos].some((g) => aCarregar.has(g)), falhou = [...ativos].some((g) => falhas.has(g));
  info.textContent = [
    n ? `${n === 1 ? '1 objeto' : `${milhares(n)} objetos`} a menos de ${milhares(raio)} km${olhoNu ? `, ${olhoNu} ${olhoNu === 1 ? 'visível' : 'visíveis'} a olho nu` : ''}.` : pede || falhou ? '' : 'Nenhum objeto dos grupos escolhidos está agora dentro deste raio. Aumenta o raio ou liga mais grupos.',
    pede && 'A carregar órbitas…', falhou && 'Um dos grupos não respondeu; tenta mais tarde.', nota,
  ].filter(Boolean).join(' ');

  const v = escolhido && detalhe(escolhido, instante(Date.now()), observador(onde));
  ficha.hidden = !v;
  if (escolhido && v) {
    const s = escolhido, fechar = el('button', 'rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-800', '✕');
    fechar.setAttribute('aria-label', 'Fechar a ficha do objeto');
    fechar.onclick = () => escolher(null);
    ficha.replaceChildren(
      el('div', 'flex items-start justify-between gap-2', el('div', 'min-w-0', el('h3', 'break-words text-lg font-semibold', nome(s)), el('p', 'text-sm text-slate-400', tipo(s))), fechar),
      pares([
        ['Altitude', `${milhares(v.altitude)} km`], ['Velocidade', `${milhares(v.kms * 3600)} km/h`], ['Em linha reta até ti', `${milhares(v.km)} km`],
        ['No céu', v.alt > 0 ? `${Math.round(v.alt)}° de altura, a ${lado(v.az)}` : 'abaixo do horizonte'],
        ['Uma volta à Terra', s.minutos < 200 ? `${Math.round(s.minutos)} min` : `${dec(s.minutos / 60)} h`],
        ['Lançado em', s.ano || 'desconhecido'], ['Iluminação', v.sol ? 'ao sol' : 'na sombra da Terra'], ['A seguir', proxima],
      ], 'mt-2 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3'),
    );
  }

  lista.replaceChildren(...ecos.slice(0, todos ? 100 : LISTA).map((e) => {
    const marca = el('span', 'size-2.5 shrink-0 rounded-full');
    marca.style.background = GRUPOS[e.s.grupo].cor;
    const b = el('button', `flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-800 ${e.s === escolhido ? 'bg-slate-800' : ''}`,
      marca, el('span', 'min-w-0 flex-1 truncate', nome(e.s)),
      ...(e.olhoNu ? [el('span', 'shrink-0 text-xs text-amber-200', 'a olho nu')] : []),
      el('span', 'shrink-0 text-sm tabular-nums text-slate-400', `${milhares(e.km)} km a ${lado(e.v.az)}`));
    b.onclick = () => escolher(e.s);
    return el('li', '', b);
  }));
  mais.hidden = n <= LISTA;
  mais.textContent = todos ? 'Mostrar menos' : n > 100 ? 'Mostrar 100' : `Mostrar os ${n}`;
}

function atualizar() { calcular(); textos(); desenhar(); }

async function ligar(g: string) {
  if (porGrupo.has(g) || aCarregar.has(g)) return;
  aCarregar.add(g); falhas.delete(g); textos();
  try {
    const partes = await Promise.allSettled(GRUPOS[g].fontes.map((f) => (f === 'stations' ? estacoes() : carregar(f, g))));
    const sats = partes.flatMap((p) => (p.status === 'fulfilled' ? p.value : []));
    if (sats.length) porGrupo.set(g, sats); else falhas.add(g);
  } finally { aCarregar.delete(g); atualizar(); }
}
const marcar = () => botoes.forEach((b) => b.setAttribute('aria-pressed', String(ativos.has(b.dataset.grupo!))));
for (const b of botoes) b.onclick = () => {
  const g = b.dataset.grupo!;
  if (ativos.delete(g)) { if (escolhido?.grupo === g) escolher(null); } else { ativos.add(g); void ligar(g); }
  try { localStorage.setItem('espaco_grupos', JSON.stringify([...ativos])); } catch { /* sem armazenamento */ }
  marcar(); atualizar();
};
marcar();

tela.onclick = (ev) => {
  const q = tela.getBoundingClientRect(), t = instante(Date.now()), o = observador(onde ?? { lat: 0, lon: 0 }), x = ev.clientX - q.left - q.width / 2, y = ev.clientY - q.top - q.height / 2;
  let perto: Eco | null = null, menor = 22;
  for (const e of ecos) { const [a, b] = ponto(detalhe(e.s, t, o) ?? e.v), d = Math.hypot(a - x, b - y); if (d < menor) { menor = d; perto = e; } }
  escolher(perto?.s ?? null);
};
mais.onclick = () => { todos = !todos; textos(); };
new IntersectionObserver(([e]) => { aVista = e.isIntersecting; }).observe(tela);

raioEl.onchange = () => {
  raio = Number(raioEl.value);
  try { localStorage.setItem('espaco_raio', String(raio)); } catch { /* sem armazenamento */ }
  rastos.clear(); desenharMapa(); atualizar();
};
let largura = 0;
new ResizeObserver(() => { if (onde && tela.clientWidth !== largura) { largura = tela.clientWidth; desenharMapa(); desenhar(); } }).observe(tela);

void localizacao.then((l) => {
  onde = l;
  if (l.motivo) nota = `${l.motivo} Mapa centrado em Lisboa.`;
  [...ativos].forEach((g) => void ligar(g));
  largura = tela.clientWidth;
  desenharMapa(); atualizar();
  setInterval(() => { if (!document.hidden) { calcular(); textos(); } }, 2000);
  setInterval(() => { if (!document.hidden && aVista) desenhar(); }, 200);
});
