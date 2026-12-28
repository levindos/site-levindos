// Descarrega do Eurocontrol o atraso à partida (todas as causas) e guarda as somas mensais dos aeroportos portugueses.
// Uso: npm run atrasos. O Eurocontrol publica um mês novo mais ou menos uma vez por mês.
import { writeFile } from 'node:fs/promises';

const DESTINO = new URL('../src/pages/aeroportos/_atrasos.json', import.meta.url);
const ano = new Date().getFullYear();
const meses = {};

for (const a of [ano - 1, ano]) {
  const r = await fetch(`https://www.eurocontrol.int/performance/data/download/csv/all_pre_departure_delays_${a}.csv`);
  if (r.status === 404 && a === ano) continue;       // em janeiro o ficheiro do ano novo ainda pode não existir
  if (!r.ok) throw new Error(`Eurocontrol ${a}: erro ${r.status}`);
  const [cabecalho, ...linhas] = (await r.text()).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const separar = (l) => l.split(',').map((c) => c.replace(/^"|"$/g, ''));
  const nomes = separar(cabecalho).map((c) => c.toUpperCase());
  const coluna = (n) => { const i = nomes.indexOf(n); if (i < 0) throw new Error(`Falta a coluna ${n}`); return i; };
  const [data, icao, voos, minutos] = ['FLT_DATE', 'APT_ICAO', 'FLT_DEP_IFR_2', 'DLY_ALL_PRE_2'].map(coluna);
  for (const l of linhas) {
    const c = separar(l);
    if (!/^LP/.test(c[icao]) || !Number(c[voos]) || c[minutos] === '') continue;
    const mes = ((meses[c[icao]] ??= {})[c[data].slice(0, 7)] ??= [0, 0]);
    mes[0] += Number(c[voos]);
    mes[1] += Number(c[minutos]);
  }
}

if (!Object.keys(meses).length) throw new Error('O Eurocontrol não trouxe nenhum aeroporto português');
// Uma linha por aeroporto: { "2026-11": [partidas, minutos de atraso] }
const linhas = Object.entries(meses).sort().map(([k, m]) =>
  `  ${JSON.stringify(k)}: ${JSON.stringify(Object.fromEntries(Object.entries(m).sort().map(([d, [v, min]]) => [d, [v, Math.round(min)]])))}`);
await writeFile(DESTINO, `{\n${linhas.join(',\n')}\n}\n`);
for (const [k, m] of Object.entries(meses)) console.log(k, Object.keys(m).length, 'meses, até', Object.keys(m).sort().at(-1));
