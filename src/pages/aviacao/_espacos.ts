// Espaços aéreos encerrados, com restrições ou com avisos. Cada fonte carrega e falha sozinha.
import type { DetalheZona, Restricao, Sigmet, Zona } from './_api-espacos';
import type { Evento, Nop } from './_nop';
import { $, dia, el, hora, localizacao, metros, pedir, trajeto, type Ponto } from './_util';

type Cor = 'vermelho' | 'laranja' | 'amarelo' | 'azul' | 'cinza';
const CORES: Record<Cor, string> = {
  vermelho: 'bg-red-500/20 text-red-200', laranja: 'bg-orange-500/20 text-orange-200', amarelo: 'bg-yellow-500/15 text-yellow-200',
  azul: 'bg-sky-500/20 text-sky-200', cinza: 'bg-slate-700/60 text-slate-200',
};
const etiqueta = (texto: string, cor: Cor) => el('span', `shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${CORES[cor]}`, texto);

function linha(titulo: string, sub: string, marca: Node, ...dentro: Node[]) {
  const d = el('details', 'group rounded-xl border border-slate-800 bg-slate-950/40');
  const s = el('summary', 'flex cursor-pointer list-none items-start gap-2 rounded-xl px-3 py-2 hover:bg-slate-800/50 [&::-webkit-details-marker]:hidden',
    el('span', 'min-w-0 flex-1', el('span', 'block font-medium break-words', titulo), el('span', 'block text-sm text-slate-400', sub)), marca,
    el('span', 'shrink-0 text-slate-500 transition-transform group-open:rotate-90', '›'));
  d.append(s, el('div', 'grid gap-2 border-t border-slate-800 px-3 py-2 text-sm text-slate-300', ...dentro));
  return d;
}
const original = (texto: string) => { const p = el('p', 'whitespace-pre-line break-words', texto); p.lang = 'en'; return p; };
const ligacao = (texto: string, href: string) => {
  const a = el('a', 'text-sky-300 hover:underline', texto) as HTMLAnchorElement;
  a.href = href;
  return a;
};
const falha = (href: string, onde: string) => el('p', 'text-sm text-orange-300', 'A fonte não respondeu. Podes ver diretamente ', ligacao(onde, href), '.');
const nivel = (pes: number) => `FL${String(Math.round(pes / 100)).padStart(3, '0')} (${metros(pes)} m)`;

// ═════════════ zonas de conflito (EASA) ═════════════
// Nome do país em inglês → em português, com os nomes que o próprio browser conhece.
const paises = new Map<string, string>();
{
  const en = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }), pt = new Intl.DisplayNames('pt-PT', { type: 'region', fallback: 'none' });
  for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) {
    const c = String.fromCharCode(a, b), n = en.of(c), p = pt.of(c);
    if (n && p) paises.set(n, p);
  }
}
const REGIOES: [RegExp, string][] = [
  [/Persian Gulf and Gulf of Oman/i, 'Golfo Pérsico e golfo de Omã'], [/Baluchistan/i, 'Paquistão: Baluchistão e Khyber Pakhtunkhwa'],
];
const nomeZona = (z: Zona) => REGIOES.find(([r]) => r.test(z.nome))?.[1]
  ?? (z.pais.split(',').map((p) => paises.get(p.trim()) ?? p.trim()).join(', ') || z.nome);

/** Resume a recomendação da EASA. Só simplifica o que reconhece; o texto original fica sempre à vista ao abrir. */
function resumir(d: DetalheZona): [string, Cor] {
  const frases = d.recomendacao.split(/\n|(?<=\.)\s/).filter((f) => /not (to )?(operate|fly)\b/i.test(f));
  const f = frases[0] ?? '';
  if (!f) return ['Voar com cautela', 'amarelo'];
  const fl = f.match(/below (?:Flight Level )?(?:\(?FL\)?)\s*(\d{3})/i)?.[1];
  if (fl) return [`Não voar abaixo de FL${fl}`, 'laranja'];
  if (/portions|over the waters|west of/i.test(f)) return ['Não voar em parte', 'vermelho'];
  if (/except/i.test(f)) return ['Não voar, com exceções', 'vermelho'];
  return ['Não voar', 'vermelho'];
}

async function zonas() {
  const caixa = $('zonas');
  let lista: Zona[];
  try { lista = await pedir('/api/espacos?fonte=easa'); } catch {
    caixa.replaceChildren(falha('https://www.easa.europa.eu/en/domains/air-operations/czibs', 'a página da EASA'));
    return;
  }
  $('zonas-n').textContent = String(lista.length);
  caixa.replaceChildren(...lista.sort((a, b) => b.desde - a.desde).map((z) => {
    const marca = el('span', 'shrink-0'), corpo = el('div', 'grid gap-2', 'A carregar…');
    const recente = Date.now() - z.desde < 14 * 86_400_000;
    const cartao = linha(nomeZona(z), `${recente ? 'Novo, ' : ''}desde ${dia(z.desde)}, ${z.ate ? `válido até ${dia(z.ate)}` : 'sem fim marcado'}`, marca, corpo);
    const fonte = () => el('p', '', ligacao('Boletim completo na EASA', `https://www.easa.europa.eu/en/node/${z.id}`));
    pedir<DetalheZona>(`/api/espacos?czib=${z.id}`).then((d) => {
      marca.append(etiqueta(...resumir(d)));
      corpo.replaceChildren(el('p', 'text-xs text-slate-400', 'Texto original, em inglês'), original(d.afetado), original(d.recomendacao), fonte());
    }).catch(() => corpo.replaceChildren(el('p', '', 'Não foi possível carregar o detalhe.'), fonte()));
    return cartao;
  }));
}

// ═════════════ eventos da rede europeia (Eurocontrol) ═════════════
const PORTAL = 'https://www.public.nm.eurocontrol.int/PUBPORTAL/gateway/spec/';
/** Duas primeiras letras do código ICAO → país. */
const PREFIXOS: Record<string, string> = {
  LP: 'Portugal', LE: 'Espanha', GC: 'Canárias', LF: 'França', EG: 'Reino Unido', EI: 'Irlanda', EB: 'Bélgica', EH: 'Países Baixos', EL: 'Luxemburgo',
  ED: 'Alemanha', ET: 'Alemanha', LS: 'Suíça', LO: 'Áustria', LI: 'Itália', LM: 'Malta', LG: 'Grécia', LC: 'Chipre', LT: 'Turquia', LB: 'Bulgária',
  LR: 'Roménia', LH: 'Hungria', LK: 'Chéquia', LZ: 'Eslováquia', LJ: 'Eslovénia', LD: 'Croácia', LQ: 'Bósnia e Herzegovina', LY: 'Sérvia e Montenegro',
  LA: 'Albânia', LW: 'Macedónia do Norte', LU: 'Moldávia', EP: 'Polónia', EK: 'Dinamarca', EN: 'Noruega', ES: 'Suécia', EF: 'Finlândia', EE: 'Estónia',
  EV: 'Letónia', EY: 'Lituânia', BI: 'Islândia', BG: 'Gronelândia', BK: 'Kosovo', UK: 'Ucrânia', UG: 'Geórgia', UD: 'Arménia', UB: 'Azerbaijão', LL: 'Israel', GM: 'Marrocos',
};
const TIPOS: [RegExp, string, Cor][] = [
  [/launch(?!ed)|spaceport|rocket|re-?entry|space debris/i, 'Lançamento espacial', 'laranja'],
  [/gun|firing|militar|missile|exercise|\bTSA\b|air ?show/i, 'Atividade militar', 'laranja'],
  [/volcan|etna\b|\bash\b/i, 'Vulcão', 'laranja'],
  [/strike|industrial action/i, 'Greve', 'laranja'],
  [/snow|\bfog\b|weather|storm|wind\b|solar|\bice\b|flood/i, 'Tempo', 'azul'],
  [/GNSS|GPS|jamming|interference/i, 'Interferência GPS', 'laranja'],
  [/(clos|clsd|unavailable|suspend)/i, 'Encerramento', 'laranja'],
];
const tipoEvento = (e: Evento): [string, Cor] => {
  const t = TIPOS.find(([r]) => r.test(e.titulo));
  return t ? [t[1], t[2]] : ['Aviso', 'cinza'];
};
/** Vão para o grupo fechado: obras e caminhos dos aeroportos, mudanças de rotas (começam por «115.019») e avisos antigos que ninguém fechou. */
const secundario = (e: Evento) => /^\d+\.\d+/.test(e.titulo) || (!e.fim && Date.now() - e.inicio > 120 * 86_400_000) || tipoEvento(e)[0] === 'Aviso' || e.aerodromo && tipoEvento(e)[0] === 'Encerramento' && !/rwy|runway|airport clos|aerodrome clos/i.test(e.titulo);

function cartaoEvento(e: Evento) {
  const onde = e.aerodromo ? e.locais.map((l) => l.nome ? `${nomeProprio(l.nome.replace(/\s*\/\s*/g, ' / '))} (${l.codigo})` : l.codigo).join(', ')
    : [...new Set(e.locais.map((l) => PREFIXOS[l.codigo.slice(0, 2)] ?? l.codigo))].join(', ');
  const futuro = e.inicio > Date.now();
  const quando = `${futuro ? 'a partir de' : 'desde'} ${dia(e.inicio)}${e.fim && e.fim > e.inicio ? ` até ${dia(e.fim)}` : e.fim ? '' : ', sem fim marcado'}`;
  const titulo = el('span', 'block font-medium break-words', e.titulo);
  titulo.lang = 'en';
  return el('li', 'flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2',
    el('span', 'min-w-0 flex-1', titulo, el('span', 'block text-sm text-slate-400', [onde, quando].filter(Boolean).join(' · '))),
    etiqueta(...tipoEvento(e)));
}

async function eventos() {
  const caixa = $('eventos');
  let nop: Nop;
  try { nop = await pedir('/api/espacos?fonte=nop'); } catch {
    caixa.replaceChildren(falha(PORTAL, 'o portal da Eurocontrol'));
    return;
  }
  const portugal = (e: Evento) => e.locais.some((l) => l.codigo.startsWith('LP'));
  const lista = nop.eventos.sort((a, b) => Number(portugal(b)) - Number(portugal(a)) || Number(a.aerodromo) - Number(b.aerodromo) || b.inicio - a.inicio);
  const rede = lista.filter((e) => !secundario(e)), outros = lista.filter(secundario);
  $('eventos-n').textContent = String(rede.length);
  const partes: Node[] = [];
  if (nop.noticia) {
    const d = linha('Situação da rede hoje', `resumo da Eurocontrol das ${hora(nop.noticia.hora)} de ${dia(nop.noticia.hora)}`, etiqueta('Resumo', 'cinza'),
      el('p', 'text-xs text-slate-400', 'Texto original, em inglês'), original(nop.noticia.texto));
    partes.push(d);
  }
  partes.push(el('ul', 'grid gap-2', ...rede.map(cartaoEvento)));
  if (outros.length) partes.push(linha(`Outros avisos (${outros.length})`, 'obras nos aeroportos, mudanças de rotas e avisos antigos ainda abertos', el('span'), el('ul', 'grid gap-2', ...outros.map(cartaoEvento))));
  caixa.replaceChildren(...partes);
}

// ═════════════ fenómenos meteorológicos (SIGMET) ═════════════
const PERIGOS: Record<string, [string, Cor]> = {
  TS: ['Trovoadas', 'laranja'], TURB: ['Turbulência', 'laranja'], ICE: ['Formação de gelo', 'azul'], VA: ['Cinza vulcânica', 'vermelho'],
  MTW: ['Ondas de montanha', 'laranja'], TC: ['Ciclone tropical', 'vermelho'], DS: ['Tempestade de poeira', 'laranja'], SS: ['Tempestade de areia', 'laranja'],
  RDOACT: ['Nuvem radioativa', 'vermelho'],
};
const CURTOS: Record<string, string> = { ICE: 'Gelo', MTW: 'Vento', VA: 'Vulcão', TC: 'Ciclone', DS: 'Poeira', SS: 'Areia', RDOACT: 'Radiação' };
const GRAUS: Record<string, string> = { SEV: 'forte', EMBD: 'dentro de nuvens', FRQ: 'frequentes', OBSC: 'encobertas', SQL: 'em linha', ISOL: 'isoladas', OCNL: 'ocasionais', HVY: 'intensa' };
const nomeProprio = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (l) => l.toUpperCase());
let sigmets: Sigmet[] | null = null, aqui: Ponto | null = null, mundo = false;

function dentro(p: Ponto, pontos: [number, number][]) {
  let d = false;
  for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i++) {
    const [ay, ax] = pontos[i], [by, bx] = pontos[j];
    if (ay > p.lat !== by > p.lat && p.lon < ((bx - ax) * (p.lat - ay)) / (by - ay) + ax) d = !d;
  }
  return d;
}
const naEuropa = (s: Sigmet) => s.pontos.some(([la, lo]) => la > 25 && la < 75 && lo > -45 && lo < 45);

function desenharTempo() {
  if (!sigmets) return;
  const com = sigmets.map((s) => ({
    s, km: aqui && s.pontos.length ? (dentro(aqui, s.pontos) ? 0 : Math.min(...s.pontos.map(([lat, lon]) => trajeto(aqui!, { lat, lon }).km))) : Infinity,
  })).filter(({ s }) => mundo || naEuropa(s)).sort((a, b) => a.km - b.km);
  $('tempo-n').textContent = String(com.length);
  const cartoes = com.map(({ s, km }) => {
    const [nome, cor] = PERIGOS[s.perigo] ?? [s.perigo, 'cinza' as Cor];
    const grau = s.perigo === 'VA' || s.perigo === 'TC' ? (s.grau ? `, ${nomeProprio(s.grau)}` : '') : GRAUS[s.grau] ? `, ${s.perigo === 'MTW' && s.grau === 'SEV' ? 'fortes' : GRAUS[s.grau]}` : '';
    const alturas = s.topo ? (s.base ? `de ${nivel(s.base)} a ${nivel(s.topo)}` : `até ${nivel(s.topo)}`) : '';
    const fir = nomeProprio(s.nome.replace(/^[A-Z]{4}(\/[A-Z])?\s+/, ''));
    return linha(`${nome}${grau}`, [`FIR ${fir}`, km < Infinity && (km < 1 ? 'por cima de ti' : `a ${Math.round(km / 10) * 10 || 10} km`)].filter(Boolean).join(' · '),
      etiqueta(CURTOS[s.perigo] ?? nome, cor),
      el('p', '', [alturas && `Altitude: ${alturas}.`, `Em vigor das ${hora(s.de)} às ${hora(s.ate)}${dia(s.ate) === dia(Date.now()) ? '' : ` de ${dia(s.ate)}`}.`].filter(Boolean).join(' ')),
      el('p', 'whitespace-pre-line break-words rounded-lg bg-slate-950 px-2 py-1 font-mono text-xs text-slate-400', s.texto));
  });
  $('tempo').replaceChildren(...(cartoes.length ? cartoes : [el('p', 'text-sm text-slate-400', 'Sem avisos em vigor.')]));
}

async function tempo() {
  try { sigmets = await pedir('/api/espacos?fonte=sigmet'); } catch {
    if (!sigmets) $('tempo').replaceChildren(falha('https://aviationweather.gov/gfa/#sigmet', 'o Aviation Weather Center'));
    return;
  }
  desenharTempo();
}

// ═════════════ Estados Unidos (FAA) ═════════════
const TIPOS_TFR: Record<string, [string, Cor]> = {
  VIP: ['Visita oficial', 'laranja'], HAZARDS: ['Zona de perigo', 'vermelho'], SECURITY: ['Segurança', 'laranja'], SPECIAL: ['Especial', 'cinza'],
  'SPACE OPERATIONS': ['Operação espacial', 'laranja'], 'AIR SHOWS/SPORTS': ['Festival ou desporto', 'azul'], 'UAS PUBLIC GATHERING': ['Evento público (drones)', 'azul'],
};
const DIA_EN = /[A-Z][a-z]+day, ([A-Z][a-z]+ \d{1,2}, \d{4})/g;
async function faa() {
  const caixa = $('faa');
  let lista: Restricao[];
  try { lista = await pedir('/api/espacos?fonte=faa'); } catch {
    caixa.replaceChildren(falha('https://tfr.faa.gov/', 'a página da FAA'));
    return;
  }
  const cartoes = lista.flatMap((t) => {
    const datas = [...t.texto.matchAll(DIA_EN)].map((m) => Date.parse(`${m[1]} 12:00 UTC`));
    const onde = t.texto.split(/, (?=[A-Z][a-z]+day, )/)[0];
    // só as temporárias com sítio certo: as que duram meses são zonas fixas, como parques e bases
    if (!datas.length || /^USA\b/.test(onde) || (datas[1] ?? datas[0]) - datas[0] > 60 * 86_400_000 || (datas.length < 2 && Date.now() - datas[0] > 3 * 86_400_000)) return [];
    const m = onde.match(/^(.*), ([A-Z]{2})$/);
    return [el('li', 'flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2',
      el('span', 'min-w-0 flex-1', el('span', 'block font-medium', m ? `${nomeProprio(m[1])}, ${m[2]}` : onde),
        el('span', 'block text-sm text-slate-400', datas[1] && datas[1] !== datas[0] ? `${dia(datas[0])} a ${dia(datas[1])}` : dia(datas[0]))),
      etiqueta(...(TIPOS_TFR[t.tipo] ?? [t.tipo.toLowerCase(), 'cinza'] as [string, Cor])))];
  });
  $('faa-n').textContent = String(cartoes.length);
  caixa.replaceChildren(cartoes.length ? el('ul', 'grid gap-2', ...cartoes) : el('p', 'text-sm text-slate-400', 'Sem restrições temporárias.'));
}

const botoes = [...document.querySelectorAll<HTMLButtonElement>('[data-ambito]')];
for (const b of botoes) b.onclick = () => {
  mundo = b.dataset.ambito === 'mundo';
  for (const x of botoes) x.setAttribute('aria-pressed', String(x === b));
  desenharTempo();
};
void localizacao.then((l) => { if (!l.motivo) { aqui = l; desenharTempo(); } });
void zonas(); void eventos(); void tempo(); void faa();
setInterval(() => { if (!document.hidden) void tempo(); }, 10 * 60_000);
