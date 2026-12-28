// Mapa de Portugal continental em SVG, com pontos por cima.
// Usa os contornos do módulo de meteorologia (Natural Earth), só para leitura.
import mapa from '../meteorologia/_mapa.json';

const OESTE = -9.75, ESTE = -5.95, NORTE = 42.3, SUL = 36.8;
const K = 100, KX = K * Math.cos((39.6 * Math.PI) / 180);      // 1 grau de latitude = 100 unidades
export const LARGURA = Math.round((ESTE - OESTE) * KX), ALTURA = Math.round((NORTE - SUL) * K);

export const px = (lat: number, lon: number): [number, number] => [(lon - OESTE) * KX, (NORTE - lat) * K];
export const dentro = (lat: number, lon: number) => lat > SUL && lat < NORTE && lon > OESTE && lon < ESTE;

function poligono(anel: number[], attrs: string) {
  // cada anel vem comprimido: primeiro ponto + diferenças
  let x = 0, y = 0; const pts: string[] = [];
  for (let i = 0; i < anel.length; i += 2) {
    x += anel[i]; y += anel[i + 1];
    pts.push(px(mapa.bb[1] + y * mapa.q, mapa.bb[0] + x * mapa.q).map((v) => v.toFixed(1)).join(','));
  }
  return `<polygon points="${pts.join(' ')}" ${attrs}/>`;
}

let fundo = '';
for (const [, aneis] of mapa.distritos as unknown as [string, number[][]][]) {
  for (const a of aneis) fundo += poligono(a, 'fill="#273444" stroke="#5f7387" stroke-width=".9"');
}

/** O mapa completo; «pontos» é SVG já pronto, nas coordenadas de px(). */
export const desenharMapa = (pontos: string, descricao: string) =>
  `<svg viewBox="0 0 ${LARGURA} ${ALTURA}" class="mx-auto block max-h-[560px] w-full" role="img" aria-label="${descricao}">${fundo}${pontos}</svg>`;
