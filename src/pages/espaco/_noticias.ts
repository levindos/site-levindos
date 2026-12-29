// O que vem de fora: lançamentos, clima espacial, asteroides e quem está no espaço.
import { $, daquiA, dec, dia, el, falta, hora, ligacao, milhares, pedir, semana } from './_util';

const falhou = (id: string, texto: string) => $(id).replaceChildren(el('p', 'text-slate-400', texto));

// ── lançamentos ──
interface Lancamento {
  name: string; net: string; status?: { id: number }; net_precision?: { name?: string } | null;
  launch_service_provider?: { name?: string }; rocket?: { configuration?: { full_name?: string; name?: string } };
  mission?: { name?: string; type?: string; orbit?: { name?: string } | null } | null;
  pad?: { name?: string; location?: { name?: string } };
}
const ESTADO: Record<number, [string, string]> = {
  1: ['confirmado', 'text-emerald-300'], 2: ['data provisória', 'text-slate-400'], 5: ['em pausa', 'text-amber-300'], 6: ['em voo', 'text-sky-300'], 8: ['por confirmar', 'text-slate-400'],
};
const MISSAO: Record<string, string> = {
  Communications: 'comunicações', 'Earth Science': 'observação da Terra', 'Human Exploration': 'voo tripulado', Resupply: 'reabastecimento', Navigation: 'navegação',
  'Government/Top Secret': 'governo ou secreto', 'Test Flight': 'voo de teste', 'Dedicated Rideshare': 'vários satélites', Astrophysics: 'astrofísica', 'Planetary Science': 'ciência planetária',
  'Robotic Exploration': 'exploração robótica', 'Lunar Exploration': 'exploração lunar', Suborbital: 'suborbital', Technology: 'tecnologia', Tourism: 'turismo', Biology: 'biologia', Heliophysics: 'estudo do Sol',
};
const certo = (l: Lancamento) => /second|minute|hour/i.test(l.net_precision?.name ?? 'minute');
const partes = (l: Lancamento) => { const [f, ...m] = l.name.split(' | '); return { foguetao: l.rocket?.configuration?.full_name ?? f, missao: m.join(' | ') || l.mission?.name || f }; };
let lancamentos: Lancamento[] = [];

function desenharLancamentos() {
  const agora = Date.now(), l = lancamentos.filter((x) => Date.parse(x.net) > agora - 20 * 60_000 && ![3, 4, 7].includes(x.status?.id ?? 0));
  if (!l.length) return falhou('lancamentos', 'Sem lançamentos anunciados.');
  const [p, ...resto] = l, a = partes(p), t = Date.parse(p.net), [estado, cor] = ESTADO[p.status?.id ?? 0] ?? ['', ''];
  const tipo = p.mission?.type && MISSAO[p.mission.type];
  $('lancamentos').replaceChildren(
    el('div', 'rounded-xl border border-sky-500/40 bg-sky-500/5 p-4',
      el('p', 'text-sm text-slate-300', 'A seguir', ...(estado ? [' · ', el('span', cor, estado)] : [])),
      el('p', 'mt-1 break-words text-lg font-semibold', a.missao),
      el('p', 'my-2 text-3xl font-bold tabular-nums text-sky-200', !certo(p) ? daquiA(t) : t > agora ? falta(t - agora, true) : 'a descolar'),
      el('p', 'text-sm text-slate-300', `${semana(t)}, ${dia(t)}${certo(p) ? `, às ${hora(t)}` : ', hora por definir'}`),
      el('p', 'text-sm text-slate-400', [a.foguetao, p.launch_service_provider?.name, tipo].filter(Boolean).join(' · ')),
      el('p', 'text-sm text-slate-400', p.pad?.location?.name ?? '')),
    el('ul', 'mt-2 divide-y divide-slate-800', ...resto.slice(0, 7).map((x) => {
      const q = partes(x), n = Date.parse(x.net);
      return el('li', 'flex items-baseline justify-between gap-3 py-2',
        el('div', 'min-w-0', el('p', 'truncate font-medium', q.missao), el('p', 'truncate text-sm text-slate-400', `${q.foguetao} · ${x.pad?.location?.name ?? ''}`)),
        el('div', 'shrink-0 text-right', el('p', 'tabular-nums text-sky-200', certo(x) && n > agora ? falta(n - agora) : daquiA(n)), el('p', 'text-sm text-slate-400', `${dia(n)}${certo(x) ? `, ${hora(n)}` : ''}`)));
    })));
}
async function pedirLancamentos() {
  try { lancamentos = ((await (await pedir('lancamentos')).json()) as { results: Lancamento[] }).results; } catch { /* fica com os que tinha */ }
}
void pedirLancamentos().then(() => {
  if (!lancamentos.length) return falhou('lancamentos', 'A lista de lançamentos não respondeu; tenta mais tarde.');
  desenharLancamentos();
  setInterval(() => { if (!document.hidden) desenharLancamentos(); }, 1000);
  setInterval(() => { if (!document.hidden) void pedirLancamentos(); }, 20 * 60_000);
});

// ── clima espacial ──
const NIVEL = ['nada a assinalar', 'fraca', 'moderada', 'forte', 'severa', 'extrema'];
/** O Kp vem em terços; a NOAA arredonda-o para dizer a intensidade (4,67 já conta como 5). */
const intensidade = (kp: number) => ['campo magnético calmo', 'campo magnético agitado', 'tempestade fraca', 'tempestade moderada', 'tempestade forte', 'tempestade severa', 'tempestade extrema'][Math.max(0, Math.round(kp) - 3)];
const quadro = (titulo: string, valor: string, extra: string) =>
  el('div', 'rounded-xl bg-slate-950/40 p-3', el('p', 'text-xs text-slate-400', titulo), el('p', 'text-xl font-semibold', valor), el('p', 'text-sm text-slate-400', extra));
void (async () => {
  const [a, b] = await Promise.allSettled([pedir('kp').then((r) => r.json()), pedir('escalas').then((r) => r.json())]);
  const caixas: Node[] = [];
  if (a.status === 'fulfilled' && Array.isArray(a.value)) {
    const kps = (a.value as Record<string, unknown>[]).map((x) => ({ t: Date.parse(`${String(x.time_tag).replace(' ', 'T').replace(/Z$/, '')}Z`), kp: Number(x.kp ?? x.Kp), previsto: x.observed === 'predicted' })).filter((x) => x.t && isFinite(x.kp));
    const atual = kps.filter((x) => !x.previsto && x.t <= Date.now()).at(-1), max = kps.filter((x) => x.t > Date.now()).sort((x, y) => y.kp - x.kp)[0];
    if (atual) caixas.push(quadro('Índice Kp agora (0 a 9)', dec(atual.kp), intensidade(atual.kp)));
    if (max) caixas.push(quadro('Máximo previsto, 3 dias', dec(max.kp), `${intensidade(max.kp)}, ${semana(max.t)} às ${hora(max.t)}`));
  }
  if (b.status === 'fulfilled') {
    const h = (b.value as Record<string, Record<string, { Scale?: string | null }>>)['0'];
    const n = (k: string) => Number(h?.[k]?.Scale ?? 0);
    if (h) caixas.push(quadro('Erupções solares', `R${n('R')}`, n('R') ? `perturbação ${NIVEL[n('R')]} nas comunicações rádio` : 'sem efeito nas comunicações rádio'), quadro('Radiação solar', `S${n('S')}`, NIVEL[n('S')]));
  }
  if (caixas.length) $('clima').replaceChildren(...caixas); else falhou('clima', 'Os dados do clima espacial não responderam.');
})();

// ── asteroides ──
const LD = 384_400, UA = 149_597_870.7;
/** Tamanho provável a partir do brilho, para superfícies claras e escuras. */
function tamanho(h: number, diametro: number | null) {
  const f = (m: number) => (m >= 1000 ? `${dec(m / 1000)} km` : `${milhares(m >= 100 ? Math.round(m / 10) * 10 : m)} m`);
  if (diametro) return f(diametro * 1000);
  const m = (p: number) => (1_329_000 / Math.sqrt(p)) * 10 ** (-h / 5);
  return `${f(m(0.25))} a ${f(m(0.05))}`;
}
void (async () => {
  try {
    const j = (await (await pedir('asteroides')).json()) as { fields?: string[]; data?: (string | null)[][] };
    const i = (c: string) => j.fields!.indexOf(c);
    const l = (j.data ?? []).map((d) => ({
      nome: d[i('des')]!, t: (Number(d[i('jd')]) - 2_440_587.5) * 864e5, km: Number(d[i('dist')]) * UA, kmh: Number(d[i('v_rel')]) * 3600, tam: tamanho(Number(d[i('h')]), Number(d[i('diameter')]) || null),
    })).filter((x) => x.t > Date.now()).slice(0, 6);
    if (!l.length) return falhou('asteroides', 'Nenhum conhecido a menos de 10 distâncias da Lua nos próximos 30 dias.');
    $('asteroides').replaceChildren(el('ul', 'divide-y divide-slate-800', ...l.map((x) => el('li', 'flex items-baseline justify-between gap-3 py-2',
      el('div', 'min-w-0', el('p', 'font-medium', x.nome), el('p', 'text-sm text-slate-400', `${x.tam}, a ${milhares(x.kmh)} km/h`)),
      el('div', 'shrink-0 text-right', el('p', 'tabular-nums', `${milhares(x.km / 1000)} mil km`), el('p', 'text-sm text-slate-400', `${dec(x.km / LD)}× a Lua · ${dia(x.t)}`))))));
  } catch { falhou('asteroides', 'A lista de asteroides não respondeu; tenta mais tarde.'); }
})();

// ── pessoas no espaço ──
interface Pessoa { name: string; country: string; agency: string; iss: boolean; launched: number; url: string }
const PAISES: Record<string, string> = {
  'United States': 'Estados Unidos', Russia: 'Rússia', China: 'China', Japan: 'Japão', Canada: 'Canadá', Italy: 'Itália', France: 'França', Germany: 'Alemanha', Spain: 'Espanha', Portugal: 'Portugal',
  Poland: 'Polónia', India: 'Índia', Hungary: 'Hungria', Denmark: 'Dinamarca', Sweden: 'Suécia', 'United Kingdom': 'Reino Unido', Belgium: 'Bélgica', Switzerland: 'Suíça', Pakistan: 'Paquistão',
  'Saudi Arabia': 'Arábia Saudita', 'United Arab Emirates': 'Emirados Árabes Unidos', Turkey: 'Turquia', Belarus: 'Bielorrússia',
};
void (async () => {
  try {
    const { people } = (await (await pedir('pessoas')).json()) as { people: Pessoa[] };
    $('pessoas-n').textContent = String(people.length);
    const grupo = (titulo: string, l: Pessoa[]) => (l.length ? [el('div', '', el('h3', 'mb-1 text-sm font-semibold text-slate-300', `${titulo} (${l.length})`),
      el('ul', 'grid gap-1', ...l.map((p) => el('li', 'flex items-baseline justify-between gap-3', ligacao(p.url, p.name, 'min-w-0 truncate hover:underline'),
        el('span', 'shrink-0 text-sm text-slate-400', `${PAISES[p.country] ?? p.country} · há ${Math.floor((Date.now() / 1000 - p.launched) / 86_400)} dias`)))))] : []);
    $('pessoas').replaceChildren(...grupo('Estação Espacial Internacional', people.filter((p) => p.iss)), ...grupo('Estação chinesa Tiangong e outras naves', people.filter((p) => !p.iss)));
  } catch { falhou('pessoas', 'A lista não respondeu; tenta mais tarde.'); }
})();
