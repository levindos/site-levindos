// Próximas passagens da Estação Espacial Internacional que se veem a olho nu.
import { iss, passagens } from './_satelites';
import { $, dia, el, hora, lado, localizacao, semana } from './_util';

const caixa = $('passagens');
void (async () => {
  const onde = await localizacao;
  try {
    const s = await iss();
    if (!s) throw new Error('sem ISS');
    const lista = passagens(s, onde, Date.now(), 240).filter((p) => p.ver && p.alt >= 15).slice(0, 6);
    if (!lista.length) { caixa.replaceChildren(el('p', 'text-slate-400', 'Nos próximos 10 dias não há passagens visíveis daqui.')); return; }
    caixa.replaceChildren(el('ul', 'divide-y divide-slate-800', ...lista.map((p) => el('li', 'py-2 sm:flex sm:items-baseline sm:justify-between sm:gap-3',
      el('div', '', el('span', 'font-medium', `${semana(p.ver![0])}, ${dia(p.ver![0])}`), el('span', 'ml-2 tabular-nums text-sky-200', `${hora(p.ver![0])} às ${hora(p.ver![1])}`)),
      el('span', 'block text-sm text-slate-400', `de ${lado(p.azInicio)} para ${lado(p.azFim)}, até ${Math.round(p.alt)}° de altura`)))));
  } catch { caixa.replaceChildren(el('p', 'text-slate-400', 'As órbitas não responderam; tenta mais tarde.')); }
})();
