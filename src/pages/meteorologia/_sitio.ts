// Descobre em que distrito ou ilha fica um ponto, pelos contornos do mapa, para saber que avisos do IPMA mostrar.
import { LOCAIS, type Local } from './_dados';
import mapa from './_mapa.json';

/** Um local com avisos (area) ou, fora de Portugal, sem eles. */
export type Sitio = Pick<Local, 'nome' | 'lat' | 'lon'> & Partial<Pick<Local, 'area' | 'regiao'>>;

const distritos = mapa.distritos as unknown as [string, number[][]][];

/** Pontos [lon, lat] de um anel comprimido (primeiro ponto + diferenças). */
function pontos(anel: number[]) {
  let x = 0, y = 0;
  const p: [number, number][] = [];
  for (let i = 0; i < anel.length; i += 2) {
    x += anel[i]; y += anel[i + 1];
    p.push([mapa.bb[0] + x * mapa.q, mapa.bb[1] + y * mapa.q]);
  }
  return p;
}

/** Distância aproximada em km ao anel: 0 se o ponto estiver lá dentro. */
function distancia(anel: number[], lat: number, lon: number) {
  const kx = 111.3 * Math.cos((lat * Math.PI) / 180), ky = 111.2;
  const p = pontos(anel).map(([x, y]) => [(x - lon) * kx, (y - lat) * ky]);
  let dentro = false, menor = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i];
    if (ay > 0 !== by > 0 && ax + ((0 - ay) / (by - ay)) * (bx - ax) > 0) dentro = !dentro;
    const dx = bx - ax, dy = by - ay, c = dx * dx + dy * dy;
    const t = c ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / c)) : 0;
    menor = Math.min(menor, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return dentro ? 0 : menor;
}

export function sitioAtual(lat: number, lon: number): Sitio {
  const base = { lat, lon };
  // Açores: não estão no mapa; as áreas de aviso são os três grupos de ilhas
  if (lat > 36.5 && lat < 40.2 && lon > -31.7 && lon < -24.7) {
    const [area, grupo] = lon < -30 ? ['AOC', 'Ocidental'] : lon < -26.5 ? ['ACE', 'Central'] : ['AOR', 'Oriental'];
    return { ...base, nome: `Açores, Grupo ${grupo}`, area, regiao: 'Açores' };
  }
  if (lat > 32.95 && lat < 33.2 && lon > -16.5 && lon < -16.2) return { ...base, nome: 'Porto Santo', area: 'MPS', regiao: 'Madeira' };

  let melhor = '', menor = 2;      // folga de 2 km, porque os contornos são simplificados
  for (const [nome, aneis] of distritos) for (const a of aneis) {
    const d = distancia(a, lat, lon);
    if (d < menor) { menor = d; melhor = nome; }
  }
  if (melhor === 'Madeira') return { ...base, nome: 'Madeira', area: 'MCS', regiao: 'Madeira' };
  const capital = LOCAIS.find((l) => l.nome === melhor);
  if (capital) return { ...base, nome: `Distrito: ${capital.nome}`, area: capital.area, regiao: 'Continente' };
  return { ...base, nome: 'Fora de Portugal' };
}
