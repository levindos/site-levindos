// Sol e lua: horas de nascer e de se pôr, e fase da lua. É tudo calculado no browser, sem pedir dados a ninguém.
import { Body, Illumination, MoonPhase, Observer, SearchRiseSet } from 'astronomy-engine';

export interface Astro { nasce: number | null; poe: number | null }

/** Nascer e pôr a partir do início do dia. Se não houver nesse dia, vem o do dia seguinte; null se não houver em nenhum. */
function nascerPor(astro: Body, lat: number, lon: number, inicioDia: number): Astro {
  const onde = new Observer(lat, lon, 0);
  const procurar = (sentido: 1 | -1) =>
    SearchRiseSet(astro, onde, sentido, new Date(inicioDia), 2)?.date.getTime() ?? null;
  return { nasce: procurar(1), poe: procurar(-1) };
}

// ângulo (0° = nova, 180° = cheia) em que acaba cada fase; as quatro principais duram cerca de um dia
const FASES: [number, string, string][] = [
  [7, 'Lua nova', '🌑'], [83, 'Lua crescente', '🌒'], [97, 'Quarto crescente', '🌓'], [173, 'Gibosa crescente', '🌔'],
  [187, 'Lua cheia', '🌕'], [263, 'Gibosa minguante', '🌖'], [277, 'Quarto minguante', '🌗'], [353, 'Lua minguante', '🌘'],
  [360, 'Lua nova', '🌑'],
];

export function astros(lat: number, lon: number, inicioDia: number, agora: number) {
  const angulo = MoonPhase(new Date(agora));
  const [, nome, simbolo] = FASES.find(([fim]) => angulo <= fim)!;
  return {
    sol: nascerPor(Body.Sun, lat, lon, inicioDia),
    lua: nascerPor(Body.Moon, lat, lon, inicioDia),
    fase: { nome, simbolo, iluminada: Illumination(Body.Moon, new Date(agora)).phase_fraction },
  };
}
