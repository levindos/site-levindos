// Dados fixos do módulo de meteorologia: os locais mostrados e as tabelas de texto e cor.
// Para acrescentar ou tirar um local basta mexer na lista LOCAIS; a ordem na página é
// calculada pela latitude (de norte para sul), por isso a ordem aqui não interessa.

export type Regiao = 'Continente' | 'Madeira' | 'Açores';

export interface Local {
  nome: string;
  lat: number;
  lon: number;
  area: string;      // código da área de aviso do IPMA (idAreaAviso)
  regiao: Regiao;
}

export const REGIOES: Regiao[] = ['Continente', 'Madeira', 'Açores'];

const LISTA: Local[] = [
  { nome: 'Aveiro',            lat: 40.6405, lon: -8.6538,  area: 'AVR', regiao: 'Continente' },
  { nome: 'Beja',              lat: 38.0151, lon: -7.8632,  area: 'BJA', regiao: 'Continente' },
  { nome: 'Braga',             lat: 41.5454, lon: -8.4265,  area: 'BRG', regiao: 'Continente' },
  { nome: 'Bragança',          lat: 41.8061, lon: -6.7567,  area: 'BGC', regiao: 'Continente' },
  { nome: 'Castelo Branco',    lat: 39.8222, lon: -7.4909,  area: 'CBO', regiao: 'Continente' },
  { nome: 'Coimbra',           lat: 40.2033, lon: -8.4103,  area: 'CBR', regiao: 'Continente' },
  { nome: 'Évora',             lat: 38.5714, lon: -7.9135,  area: 'EVR', regiao: 'Continente' },
  { nome: 'Faro',              lat: 37.0194, lon: -7.9304,  area: 'FAR', regiao: 'Continente' },
  { nome: 'Guarda',            lat: 40.5373, lon: -7.2676,  area: 'GDA', regiao: 'Continente' },
  { nome: 'Leiria',            lat: 39.7436, lon: -8.8071,  area: 'LRA', regiao: 'Continente' },
  { nome: 'Lisboa',            lat: 38.7223, lon: -9.1393,  area: 'LSB', regiao: 'Continente' },
  { nome: 'Portalegre',        lat: 39.2967, lon: -7.4285,  area: 'PTG', regiao: 'Continente' },
  { nome: 'Porto',             lat: 41.1496, lon: -8.6109,  area: 'PTO', regiao: 'Continente' },
  { nome: 'Santarém',          lat: 39.2362, lon: -8.6868,  area: 'STM', regiao: 'Continente' },
  { nome: 'Setúbal',           lat: 38.5244, lon: -8.8882,  area: 'STB', regiao: 'Continente' },
  { nome: 'Viana do Castelo',  lat: 41.6932, lon: -8.8329,  area: 'VCT', regiao: 'Continente' },
  { nome: 'Vila Real',         lat: 41.3006, lon: -7.7441,  area: 'VRL', regiao: 'Continente' },
  { nome: 'Viseu',             lat: 40.6566, lon: -7.9125,  area: 'VIS', regiao: 'Continente' },
  // Ilhas: as capitais dos antigos distritos.
  { nome: 'Funchal',           lat: 32.6669, lon: -16.9241, area: 'MCS', regiao: 'Madeira' },
  { nome: 'Angra do Heroísmo', lat: 38.6548, lon: -27.2178, area: 'ACE', regiao: 'Açores' },
  { nome: 'Horta',             lat: 38.5347, lon: -28.6300, area: 'ACE', regiao: 'Açores' },
  { nome: 'Ponta Delgada',     lat: 37.7412, lon: -25.6756, area: 'AOR', regiao: 'Açores' },
];

/** Continente, Madeira e Açores, cada um de norte para sul. */
export const LOCAIS: Local[] = [...LISTA].sort(
  (a, b) => REGIOES.indexOf(a.regiao) - REGIOES.indexOf(b.regiao) || b.lat - a.lat,
);

// Código WMO do Open-Meteo → [texto, símbolo de dia, símbolo de noite, cor (null = conforme dia/noite)]
export const CONDICOES: Record<number, [string, string, string, string | null]> = {
  0: ["Céu limpo", "☀", "☾", null],
  1: ["Céu pouco nublado", "☀", "☾", null],
  2: ["Parcialmente nublado", "⛅", "☁", null],
  3: ["Céu encoberto", "☁", "☁", "#aab4c0"],
  45: ["Nevoeiro", "≡", "≡", "#aab4c0"],
  48: ["Nevoeiro com geada", "≡", "≡", "#aab4c0"],
  51: ["Chuvisco fraco", "☂", "☂", "#6cb6ff"],
  53: ["Chuvisco", "☂", "☂", "#6cb6ff"],
  55: ["Chuvisco forte", "☂", "☂", "#6cb6ff"],
  56: ["Chuvisco gelado", "☂", "☂", "#6cb6ff"],
  57: ["Chuvisco gelado forte", "☂", "☂", "#6cb6ff"],
  61: ["Chuva fraca", "☔", "☔", "#6cb6ff"],
  63: ["Chuva", "☔", "☔", "#6cb6ff"],
  65: ["Chuva forte", "☔", "☔", "#6cb6ff"],
  66: ["Chuva gelada", "☔", "☔", "#6cb6ff"],
  67: ["Chuva gelada forte", "☔", "☔", "#6cb6ff"],
  71: ["Neve fraca", "❄", "❄", "#e6f2ff"],
  73: ["Neve", "❄", "❄", "#e6f2ff"],
  75: ["Neve forte", "❄", "❄", "#e6f2ff"],
  77: ["Grãos de neve", "❄", "❄", "#e6f2ff"],
  80: ["Aguaceiros fracos", "☔", "☔", "#6cb6ff"],
  81: ["Aguaceiros", "☔", "☔", "#6cb6ff"],
  82: ["Aguaceiros fortes", "☔", "☔", "#6cb6ff"],
  85: ["Aguaceiros de neve", "❄", "❄", "#e6f2ff"],
  86: ["Aguaceiros de neve fortes", "❄", "❄", "#e6f2ff"],
  95: ["Trovoada", "⛈", "⛈", "#ffb547"],
  96: ["Trovoada com granizo", "⛈", "⛈", "#ffb547"],
  99: ["Trovoada com granizo forte", "⛈", "⛈", "#ffb547"],
};

export type Nivel = 'red' | 'orange' | 'yellow';

// Nível de aviso do IPMA → [fundo, letra, nome], do mais grave para o menos grave
export const AVISO_CORES: Record<Nivel, [string, string, string]> = {
  red: ['#e5383b', '#ffffff', 'Vermelho'],
  orange: ['#ff8a1f', '#1b1b1b', 'Laranja'],
  yellow: ['#f2c037', '#1b1b1b', 'Amarelo'],
};
