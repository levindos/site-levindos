// Radar do céu: o centro é o ponto por cima da cabeça, a borda é o horizonte. Desenhado num canvas, porque podem ser milhares de objetos.
import { alturaSol, carregar, detalhe, estacoes, iluminado, instante, observador, olhar, passagens, type Satelite } from './_satelites';
import { $, dec, el, hora, lado, localizacao, milhares, pares, type Ponto } from './_util';

const GRUPOS: Record<string, { cor: string; fontes: string[]; nome: string }> = {
  estacoes: { cor: '#fbbf24', fontes: ['stations'], nome: 'estação espacial ou nave' },
  brilhantes: { cor: '#4ade80', fontes: ['visual'], nome: 'objeto brilhante' },
  navegacao: { cor: '#38bdf8', fontes: ['gnss'], nome: 'satélite de navegação' },
  ciencia: { cor: '#2dd4bf', fontes: ['weather', 'science'], nome: 'satélite de meteorologia ou ciência' },
  recentes: { cor: '#f472b6', fontes: ['last-30-days'], nome: 'lançado há menos de 30 dias' },
  starlink: { cor: '#c4b5fd', fontes: ['starlink'], nome: 'satélite de internet Starlink' },
  detritos: { cor: '#f87171', fontes: ['fengyun-1c-debris', 'cosmos-2251-debris', 'iridium-33-debris'], nome: 'detrito' },
};
const LISTA = 8, VOLTA = 6000;
interface Eco { s: Satelite; alt: number; az: number; km: number; olhoNu: boolean }

const tela = $<HTMLCanvasElement>('ceu'), c = tela.getContext('2d')!;
const info = $('ceu-info'), ficha = $('ceu-ficha'), lista = $('ceu-lista'), mais = $('ceu-mais');
const botoes = [...document.querySelectorAll<HTMLButtonElement>('[data-grupo]')];
const parado = matchMedia('(prefers-reduced-motion: reduce)');

let onde: Ponto | null = null, nota = '';
const porGrupo = new Map<string, Satelite[]>();
const ativos = new Set<string>();
const falhas = new Set<string>(), aCarregar = new Set<string>();
let ecos: Eco[] = [], escolhido: Satelite | null = null, rasto: [number, number][] = [], proxima = '', todos = false, aVista = true;

try { for (const g of JSON.parse(localStorage.getItem('espaco_grupos') ?? 'null') ?? []) if (GRUPOS[g]) ativos.add(g); } catch { /* sem armazenamento */ }
if (!ativos.size) ['estacoes', 'brilhantes', 'ciencia'].forEach((g) => ativos.add(g));

const tipo = (s: Satelite) => (/ R\/B/.test(s.nome) ? 'corpo de foguetão' : / DEB\b/.test(s.nome) ? 'detrito' : GRUPOS[s.grupo].nome);
const nome = (s: Satelite) => (s.id === '25544' ? 'Estação Espacial (ISS)' : s.id === '48274' ? 'Estação chinesa (Tiangong)' : s.id === '20580' ? 'Telescópio Hubble' : s.nome);

/** Do céu para o quadro: norte em cima, leste à direita, como numa bússola pousada na mesa. */
function ponto(alt: number, az: number, r: number): [number, number] {
  const d = ((90 - alt) / 90) * r, a = (az * Math.PI) / 180;
  return [Math.sin(a) * d, -Math.cos(a) * d];
}

function calcular() {
  if (!onde) return;
  const t = instante(Date.now()), o = observador(onde), noite = alturaSol(t, o) < -6, vistos = new Set<string>();
  ecos = [];
  for (const [g, sats] of porGrupo) if (ativos.has(g)) for (const s of sats) {
    if (vistos.has(s.id)) continue;      // o mesmo objeto pode vir em mais de um grupo
    vistos.add(s.id);
    const v = olhar(s, t, o);
    if (!v || v.alt < 0) continue;
    const brilha = g === 'estacoes' ? s.id === '25544' || s.id === '48274' : g === 'brilhantes';
    ecos.push({ s, alt: v.alt, az: v.az, km: v.km, olhoNu: noite && brilha && v.alt > 10 && iluminado(v.eci, t) });
  }
  ecos.sort((a, b) => Number(b.olhoNu) - Number(a.olhoNu) || b.alt - a.alt);      // primeiro os que se veem
}

function desenhar(agora: number) {
  const lado = tela.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
  if (tela.width !== Math.round(lado * dpr)) tela.width = tela.height = Math.round(lado * dpr);
  const r = lado / 2 - 20;
  c.setTransform(dpr, 0, 0, dpr, (lado / 2) * dpr, (lado / 2) * dpr);
  c.clearRect(-lado, -lado, lado * 2, lado * 2);

  c.fillStyle = '#03130d';
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  const volta = parado.matches ? null : (agora % VOLTA) / VOLTA;
  if (volta !== null) {
    const g = c.createConicGradient(volta * 2 * Math.PI - Math.PI / 2, 0, 0);
    g.addColorStop(0, 'rgb(52 211 153 / 0)'); g.addColorStop(0.78, 'rgb(52 211 153 / 0)'); g.addColorStop(0.997, 'rgb(52 211 153 / .4)'); g.addColorStop(1, 'rgb(167 243 208 / .9)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  }
  c.strokeStyle = 'rgb(52 211 153 / .4)'; c.lineWidth = 1;
  for (const a of [0, 30, 60]) { c.beginPath(); c.arc(0, 0, ((90 - a) / 90) * r, 0, 7); c.stroke(); }
  c.strokeStyle = 'rgb(52 211 153 / .2)';
  c.beginPath(); c.moveTo(0, -r); c.lineTo(0, r); c.moveTo(-r, 0); c.lineTo(r, 0); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#a7f3d0'; c.font = '600 13px system-ui, sans-serif';
  for (const [l, x, y] of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['O', -1, 0]] as const) c.fillText(l, x * (r + 11), y * (r + 11));
  c.fillStyle = 'rgb(167 243 208 / .75)'; c.font = '11px system-ui, sans-serif';
  for (const a of [30, 60]) c.fillText(`${a}°`, 13, -((90 - a) / 90) * r + 9);

  if (rasto.length) {
    c.strokeStyle = '#fff'; c.setLineDash([3, 4]); c.beginPath();
    rasto.forEach(([alt, az], i) => { const [x, y] = ponto(alt, az, r); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
    c.stroke(); c.setLineDash([]);
  }
  const muitos = ecos.length > 400;
  for (const e of ecos) {
    const [x, y] = ponto(e.alt, e.az, r), sel = e.s === escolhido;
    // Cada objeto acende quando a linha passa e esmorece até à volta seguinte.
    const passou = volta === null || sel ? 0 : (volta - e.az / 360 + 1) % 1;
    const brilho = volta === null ? 0.9 : Math.max(0.4, 1 - passou * 1.1), raio = sel ? 6 : e.s.grupo === 'estacoes' ? 4.5 : muitos ? 1.8 : 3;
    c.fillStyle = GRUPOS[e.s.grupo].cor;
    if (!muitos && volta !== null && passou < 0.3) { c.globalAlpha = 0.35 * (1 - passou / 0.3); c.beginPath(); c.arc(x, y, raio * 3, 0, 7); c.fill(); }
    c.globalAlpha = sel ? 1 : brilho;
    c.beginPath(); c.arc(x, y, raio, 0, 7); c.fill();
    if (e.olhoNu || sel) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, raio + 3, 0, 7); c.stroke(); }
    c.globalAlpha = 1;
    if (sel || e.s.id === '25544' || e.s.id === '48274') {
      const l = sel ? nome(e.s) : e.s.id === '25544' ? 'ISS' : 'Tiangong';
      c.font = '600 12px system-ui, sans-serif'; c.strokeStyle = '#020617'; c.lineWidth = 3; c.fillStyle = '#fff';
      const meia = c.measureText(l).width / 2, lx = Math.max(-lado / 2 + meia + 2, Math.min(lado / 2 - meia - 2, x)), ly = y > r - 24 ? y - 16 : y + 16;
      c.strokeText(l, lx, ly); c.fillText(l, lx, ly);
    }
  }
}

function escolher(s: Satelite | null) {
  escolhido = s; rasto = []; proxima = '';
  if (s && onde) {
    const agora = Date.now(), o = observador(onde), visivel = (olhar(s, instante(agora), o)?.alt ?? -1) > 0;
    if (visivel) for (let i = 0; i <= 120; i++) {      // o caminho que falta até ao horizonte
      const v = olhar(s, instante(agora + i * (s.minutos > 300 ? 180_000 : 20_000)), o);
      if (!v || v.alt < 0) break;
      rasto.push([v.alt, v.az]);
    }
    const [p] = passagens(s, onde, agora, s.minutos > 300 ? 30 : 24, 0, 1);
    proxima = !p ? 'não passa nas próximas 24 h' : p.inicio <= agora
      ? p.fim - agora > 23 * 3.6e6 ? 'sempre acima do horizonte' : `desaparece às ${hora(p.fim)}, a ${lado(p.azFim)}`
      : `nasce às ${hora(p.inicio)}, a ${lado(p.azInicio)}`;
  }
  textos();
}

function textos() {
  if (!onde) return;
  const n = ecos.length, olhoNu = ecos.filter((e) => e.olhoNu).length;
  const pede = [...ativos].some((g) => aCarregar.has(g)), falhou = [...ativos].some((g) => falhas.has(g));
  info.textContent = [
    n ? `${n === 1 ? '1 objeto' : `${milhares(n)} objetos`} acima do horizonte${olhoNu ? `, ${olhoNu} ${olhoNu === 1 ? 'visível' : 'visíveis'} a olho nu` : ''}.` : pede || falhou ? '' : 'Nenhum objeto dos grupos escolhidos acima do horizonte.',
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
        ['Altitude', `${milhares(v.altitude)} km`], ['Velocidade', `${milhares(v.kms * 3600)} km/h`], ['Distância de ti', `${milhares(v.km)} km`],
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
      el('span', 'shrink-0 text-sm tabular-nums text-slate-400', `${Math.round(e.alt)}° ${lado(e.az)}`));
    b.onclick = () => escolher(e.s);
    return el('li', '', b);
  }));
  mais.hidden = n <= LISTA;
  mais.textContent = todos ? 'Mostrar menos' : n > 100 ? 'Mostrar 100' : `Mostrar os ${n}`;
}

function atualizar() { calcular(); textos(); if (parado.matches) desenhar(0); }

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
  const q = tela.getBoundingClientRect(), x = ev.clientX - q.left - q.width / 2, y = ev.clientY - q.top - q.height / 2;
  let perto: Eco | null = null, menor = 22;
  for (const e of ecos) { const [a, b] = ponto(e.alt, e.az, q.width / 2 - 20), d = Math.hypot(a - x, b - y); if (d < menor) { menor = d; perto = e; } }
  escolher(perto?.s ?? null);
};
mais.onclick = () => { todos = !todos; textos(); };
new IntersectionObserver(([e]) => { aVista = e.isIntersecting; }).observe(tela);

function animar(agora: number) {
  if (aVista && !parado.matches) desenhar(agora);
  requestAnimationFrame(animar);
}

void localizacao.then((l) => {
  onde = l;
  if (l.motivo) nota = `${l.motivo} Céu visto de Lisboa.`;
  [...ativos].forEach((g) => void ligar(g));
  atualizar();
  setInterval(() => { if (!document.hidden) atualizar(); }, 1000);
  requestAnimationFrame(animar);
});
