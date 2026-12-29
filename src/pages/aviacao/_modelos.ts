// Procura nas marcas e modelos, e ligação direta a um modelo (/aviacao/#airbus-a320).
import { $ } from './_util';

const procura = $<HTMLInputElement>('procura'), info = $('modelos-info'), textoTotal = info.textContent;
const marcas = [...document.querySelectorAll<HTMLDetailsElement>('.marca')];

function filtrar() {
  const palavras = procura.value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/\s+/).filter(Boolean);
  let n = 0;
  for (const marca of marcas) {
    let aqui = 0;
    for (const m of marca.querySelectorAll<HTMLElement>('.modelo')) {
      m.hidden = !palavras.every((p) => m.dataset.procura!.includes(p));
      if (!m.hidden) aqui++;
    }
    marca.hidden = !aqui;
    marca.open = palavras.length > 0 && aqui > 0;
    n += aqui;
  }
  $('vazio').hidden = n > 0;
  info.textContent = palavras.length ? (n === 1 ? '1 modelo encontrado' : `${n} modelos encontrados`) : textoTotal;
}
procura.addEventListener('input', filtrar);

function abrir() {
  const m = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!(m instanceof HTMLDetailsElement) || !m.classList.contains('modelo')) return;
  if (m.hidden) { procura.value = ''; filtrar(); }
  m.closest<HTMLDetailsElement>('.marca')!.open = true;
  m.open = true;
  m.scrollIntoView();
}
addEventListener('hashchange', abrir);
abrir();
