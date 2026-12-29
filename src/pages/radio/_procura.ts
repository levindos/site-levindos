// Procura nos quadros: por número de canal ou tom, por frequência ou pelo uso.
const procura = document.getElementById('procura') as HTMLInputElement;
const simples = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const itens = [...document.querySelectorAll<HTMLElement>('[data-n]')].map((el) => ({
  el,
  numeros: el.dataset.n!.split('|'),
  freqs: el.dataset.f!.split('|'),
  texto: simples(el.dataset.t ?? ''),
}));
const dcs = document.getElementById('dcs') as HTMLDetailsElement;

function filtrar() {
  const q = simples(procura.value).trim().replace(/(\d)\.(?=\d)/g, '$1,');
  const semZeros = q.replace(/^0+(?=\d)/, '');
  const palavras = q.split(/\s+/);
  for (const { el, numeros, freqs, texto } of itens) {
    // Um número inteiro é um canal, um tom ou a parte inteira de uma frequência; com vírgula, é o início de uma frequência.
    el.hidden = q !== '' && !(
      /^\d+$/.test(q) ? numeros.some((n) => n === q || n === semZeros) || freqs.some((f) => f.split(',')[0] === q)
      : /^\d+,\d*$/.test(q) ? freqs.some((f) => f.startsWith(q))
      : palavras.every((p) => texto.includes(p)));
  }
  for (const g of document.querySelectorAll<HTMLElement>('.grupo')) g.hidden = q !== '' && !g.querySelector('[data-n]:not([hidden])');
  dcs.open = q !== '' && !dcs.hidden;
  document.getElementById('vazio')!.hidden = itens.some((i) => !i.el.hidden);
}
procura.addEventListener('input', filtrar);
// O browser pode repor o texto ao voltar à página.
if (procura.value) filtrar();
