// Página Aeroportos no browser: METAR, procura e ligação direta a uma ficha (/aeroportos/#LPPT).
import { lerMetar } from './_metar';

const MIN = 60_000;
const ATRASADO = 90 * MIN;      // os METAR saem de 30 em 30 ou de 60 em 60 minutos

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fichas = [...document.querySelectorAll<HTMLDetailsElement>('.ficha')];
const info = $('info'), procura = $<HTMLInputElement>('procura'), soMetar = $<HTMLInputElement>('so-metar');
const terra = new Map(fichas.map((f) => [f.id, f.querySelector('.resumo')!.textContent!]));
const fmtHora = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' });

let metares: Record<string, { codigo: string; hora: number }> | null = null;

function el(tag: string, classe: string, texto = '') {
  const e = document.createElement(tag);
  e.className = classe;
  e.textContent = texto;
  return e;
}

function desenhar(erro = false) {
  for (const f of fichas) {
    const caixa = f.querySelector('.metar')!, resumo = f.querySelector('.resumo')!, m = metares?.[f.id];
    if (!m) {
      resumo.textContent = terra.get(f.id)!;
      caixa.replaceChildren(el('p', 'mt-1 text-sm text-slate-400',
        metares ? 'Sem METAR nas últimas 3 horas.' : erro ? 'Não foi possível carregar o METAR.' : 'A carregar…'));
      continue;
    }
    const lido = lerMetar(m.codigo), idade = Date.now() - m.hora;
    resumo.textContent = [terra.get(f.id), lido.resumo].filter(Boolean).join(' · ');
    const lista = el('dl', 'mt-1');
    for (const [assunto, texto] of lido.linhas) {
      const linha = el('div', 'grid grid-cols-[8rem_1fr] items-baseline gap-3 border-b border-slate-800 py-1 last:border-0');
      linha.append(el('dt', 'text-sm text-slate-400', assunto), el('dd', '', texto));
      lista.append(linha);
    }
    caixa.replaceChildren(
      el('p', `mt-1 text-sm ${idade > ATRASADO ? 'text-orange-300' : 'text-slate-400'}`,
        `Observado às ${fmtHora.format(m.hora)}${idade > ATRASADO ? ', pode já ter mudado' : ''}`),
      lista,
      el('p', 'mt-2 break-words rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-slate-400', m.codigo),
    );
  }
  filtrar();
}

function filtrar() {
  const palavras = procura.value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/\s+/).filter(Boolean);
  let visiveis = 0;
  for (const f of fichas) {
    f.hidden = !palavras.every((p) => f.dataset.procura!.includes(p)) || (soMetar.checked && !metares?.[f.id]);
    if (!f.hidden) visiveis++;
  }
  for (const g of document.querySelectorAll<HTMLElement>('.grupo')) g.hidden = !g.querySelector('.ficha:not([hidden])');
  $('vazio').classList.toggle('hidden', visiveis > 0);
}

async function carregar() {
  try {
    const r = await fetch('/api/metar', { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) throw new Error(`erro ${r.status}`);
    metares = await r.json();
    info.textContent = `METAR de ${Object.keys(metares!).length} aeroportos, atualizados às ${fmtHora.format(Date.now())}`;
    desenhar();
  } catch {
    info.textContent = metares ? 'Os METAR não atualizaram; ficam os anteriores' : 'Não foi possível carregar os METAR';
    desenhar(true);
  }
}

function abrirDaLigacao() {
  const f = fichas.find((x) => x.id === location.hash.slice(1).toUpperCase());
  if (!f) return;
  f.open = true;
  f.scrollIntoView();
}

procura.addEventListener('input', filtrar);
soMetar.addEventListener('change', filtrar);
addEventListener('hashchange', abrirDaLigacao);
document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(); });
setInterval(() => { if (!document.hidden) carregar(); }, 5 * MIN);
filtrar();
abrirDaLigacao();
carregar();
