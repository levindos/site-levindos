// Fichas dos aeroportos e aeródromos com código ICAO.
// fonte 'AIP': AIP da NAV Portugal (ais.nav.pt), ou o manual VFR no caso de Portimão; consultados em dezembro de 2026.
// fonte 'OA': ourairports.com, base de dados colaborativa, para os que não estão na AIP.

export type Regiao = 'Continente' | 'Açores' | 'Madeira';
export type Tipo = 'Aeroporto' | 'Aeródromo' | 'Base aérea';
/** [cabeceiras, rumo verdadeiro da primeira em graus, comprimento em m, largura em m, piso, nota] */
export type Pista = [string, number | null, number, number, string, string?];
/** [serviço, indicativo, MHz] */
export type Frequencia = [string, string, string];

export interface Aeroporto {
  icao: string; iata: string; nome: string; terra: string; regiao: Regiao; tipo: Tipo;
  pes: number | null;          // elevação oficial, em pés
  pistas: Pista[]; radio: Frequencia[]; fonte: 'AIP' | 'OA';
}

export const SERVICOS: Record<string, string> = {
  TWR: 'Torre', APP: 'Aproximação', GND: 'Solo', DEL: 'Autorizações', ATIS: 'Informação gravada',
  AFIS: 'Informação de aeródromo', RDO: 'Rádio do aeródromo',
};

const A = 'asfalto', B = 'betão';
const a = (regiao: Regiao, tipo: Tipo, fonte: 'AIP' | 'OA', icao: string, iata: string, nome: string, terra: string,
  pes: number | null, pistas: Pista[], radio: Frequencia[]): Aeroporto =>
  ({ icao, iata, nome, terra, regiao, tipo, pes, pistas, radio, fonte });

export const AEROPORTOS: Aeroporto[] = [
  // ── Continente: aeroportos ──
  a('Continente', 'Aeroporto', 'AIP', 'LPPT', 'LIS', 'Lisboa · Humberto Delgado', 'Lisboa', 355,
    [['02/20', 22.7, 3707, 45, A]],
    [['TWR', 'Lisboa Tower', '118.105'], ['APP', 'Lisboa Approach', '119.105'], ['APP', 'Lisboa Arrival', '125.130'],
      ['APP', 'Lisboa Control', '123.980'], ['GND', 'Lisboa Ground', '121.755'], ['DEL', 'Lisboa Delivery', '118.955'],
      ['ATIS', 'Chegadas', '124.155'], ['ATIS', 'Partidas', '121.955']]),
  a('Continente', 'Aeroporto', 'AIP', 'LPPR', 'OPO', 'Porto · Francisco Sá Carneiro', 'Maia', 227,
    [['17/35', 168.8, 3480, 45, A]],
    [['TWR', 'Porto Tower', '118.005'], ['APP', 'Porto Approach', '120.910'], ['APP', 'Porto Control', '120.430'],
      ['GND', 'Porto Ground', '121.040'], ['DEL', 'Porto Delivery', '118.930'],
      ['ATIS', 'Chegadas', '124.305'], ['ATIS', 'Partidas', '121.680']]),
  a('Continente', 'Aeroporto', 'AIP', 'LPFR', 'FAO', 'Faro · Gago Coutinho', 'Faro', 24,
    [['10/28', 100.1, 2490, 45, A]],
    [['TWR', 'Faro Tower', '120.755'], ['APP', 'Faro Approach', '119.405'], ['GND', 'Faro Ground', '118.580'],
      ['ATIS', 'Chegadas', '124.205'], ['ATIS', 'Partidas', '121.560']]),
  a('Continente', 'Aeroporto', 'AIP', 'LPBJ', 'BYJ', 'Beja', 'Beja', 636,
    [['01L/19R', 5.9, 3450, 60, B], ['01R/19L', 5.9, 3449, 30, B, 'só para circulação no solo']],
    [['TWR', 'Beja Tower', '130.415'], ['APP', 'Beja Approach', '130.090'], ['GND', 'Beja Ground', '121.540']]),

  // ── Açores ──
  a('Açores', 'Aeroporto', 'AIP', 'LPPD', 'PDL', 'Ponta Delgada · João Paulo II', 'São Miguel', 259,
    [['12/30', 111.7, 2323, 45, A]],
    [['TWR', 'Ponta Delgada Tower', '118.300'], ['APP', 'Ponta Delgada Approach', '119.400'], ['ATIS', 'Ponta Delgada', '123.900']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPLA', 'TER', 'Lajes', 'Terceira', 180,
    [['15/33', 140.7, 3310, 60, A]],
    [['TWR', 'Lajes Tower', '122.100'], ['APP', 'Lajes Approach', '135.000'], ['GND', 'Lajes Ground', '121.900'],
      ['DEL', 'Lajes Delivery', '134.100'], ['ATIS', 'Lajes', '120.300']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPAZ', 'SMA', 'Santa Maria', 'Santa Maria', 308,
    [['18/36', 171.1, 3048, 60, B]],
    [['TWR', 'Santa Maria Tower', '118.100'], ['APP', 'Ponta Delgada Approach', '119.400']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPHR', 'HOR', 'Horta', 'Faial', 117,
    [['10/28', 89.7, 1595, 45, A]],
    [['TWR', 'Horta Tower', '118.000'], ['APP', 'Horta Approach', '120.600']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPPI', 'PIX', 'Pico', 'Pico', 114,
    [['09/27', 82.6, 1655, 45, A]], [['AFIS', 'Pico Information', '122.700']]),
  a('Açores', 'Aeroporto', 'OA', 'LPSJ', 'SJZ', 'São Jorge', 'São Jorge', 311,
    [['13/31', 117, 1412, 45, A]], [['AFIS', 'São Jorge', '122.300']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPGR', 'GRW', 'Graciosa', 'Graciosa', 86,
    [['09/27', 77.4, 1268, 30, A]], [['AFIS', 'Graciosa Information', '122.900']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPFL', 'FLW', 'Flores', 'Flores', 108,
    [['18/36', 168, 1342, 30, A]], [['TWR', 'Flores Tower', '118.800'], ['APP', 'Flores Approach', '118.800']]),
  a('Açores', 'Aeroporto', 'AIP', 'LPCR', 'CVU', 'Corvo', 'Corvo', 61,
    [['11/29', 96.4, 761, 30, A]], [['AFIS', 'Corvo Information', '122.300']]),

  // ── Madeira ──
  a('Madeira', 'Aeroporto', 'AIP', 'LPMA', 'FNC', 'Madeira · Cristiano Ronaldo', 'Santa Cruz', 191,
    [['05/23', 44.5, 2777, 45, A]],
    [['TWR', 'Madeira Tower', '124.660'], ['APP', 'Madeira Approach', '119.605'],
      ['ATIS', 'Chegadas', '130.355'], ['ATIS', 'Partidas', '121.630']]),
  a('Madeira', 'Aeroporto', 'AIP', 'LPPS', 'PXO', 'Porto Santo', 'Porto Santo', 340,
    [['18/36', 178.1, 3000, 45, `${A} e ${B}`]],
    [['TWR', 'Porto Santo Tower', '120.055'], ['APP', 'Madeira Approach', '119.605']]),

  // ── Continente: aeródromos, de norte para sul ──
  a('Continente', 'Aeródromo', 'OA', 'LPBG', 'BGC', 'Bragança', 'Bragança', 2241,
    [['01/19', 14, 1707, 30, A]], [['AFIS', 'Bragança Informação', '122.305']]),
  a('Continente', 'Aeródromo', 'OA', 'LPCH', 'CHV', 'Chaves', 'Chaves', 1181,
    [['16/34', null, 857, 23, A]], [['AFIS', 'Chaves Informação', '122.705']]),
  a('Continente', 'Aeródromo', 'OA', 'LPBR', 'BGZ', 'Braga', 'Braga', 247,
    [['07/25', 62, 939, 23, A]], [['RDO', 'Braga', '122.005']]),
  a('Continente', 'Aeródromo', 'OA', 'LPMI', '', 'Mirandela', 'Mirandela', 1329,
    [['17/35', null, 750, 30, A]], [['AFIS', 'Mirandela', '122.205']]),
  a('Continente', 'Aeródromo', 'OA', 'LPMU', '', 'Mogadouro', 'Mogadouro', 2344,
    [['03/21', 26, 800, 22, A]], [['RDO', 'Mogadouro', '120.100']]),
  a('Continente', 'Aeródromo', 'OA', 'LPVL', '', 'Vilar de Luz', 'Maia', 762,
    [['16/34', 155, 1709, 30, A]], [['RDO', 'Vilar de Luz', '122.405']]),
  a('Continente', 'Aeródromo', 'AIP', 'LPVR', 'VRL', 'Vila Real', 'Vila Real', 1832,
    [['02/20', 17.7, 946, 29, A]], [['AFIS', 'Vila Real Information', '124.905']]),
  a('Continente', 'Aeródromo', 'OA', 'LPIN', '', 'Espinho', 'Espinho', 10,
    [['17/35', 174, 427, 30, A]], []),
  a('Continente', 'Aeródromo', 'OA', 'LPVZ', 'VSE', 'Viseu · Gonçalves Lobato', 'Viseu', 2060,
    [['18/36', 179, 1230, 30, A]], [['AFIS', 'Viseu', '122.710']]),
  a('Continente', 'Aeródromo', 'OA', 'LPAV', '', 'São Jacinto', 'Aveiro', 26,
    [['17/35', 165, 1400, 50, A]], []),
  a('Continente', 'Aeródromo', 'OA', 'LPSE', '', 'Seia', 'Seia', 1445,
    [['08/26', 71, 1472, 29, A]], []),
  a('Continente', 'Aeródromo', 'OA', 'LPCO', 'CBP', 'Coimbra', 'Coimbra', 587,
    [['16/34', 157, 920, 30, B]], [['AFIS', 'Coimbra Informação', '122.905']]),
  a('Continente', 'Aeródromo', 'OA', 'LPLZ', '', 'Lousã', 'Lousã', 654, [], []),
  a('Continente', 'Aeródromo', 'OA', 'LPMF', '', 'Monfortinho', 'Idanha-a-Nova', null, [], []),
  a('Continente', 'Aeródromo', 'OA', 'LPCB', '', 'Castelo Branco', 'Castelo Branco', 1300,
    [['16/34', null, 1460, 30, A]], [['RDO', 'Castelo Branco Rádio', '122.555']]),
  a('Continente', 'Aeródromo', 'OA', 'LPJF', '', 'Leiria', 'Leiria', 151,
    [['02/20', 14, 500, 11, A]], [['RDO', 'Leiria Rádio', '121.255']]),
  a('Continente', 'Aeródromo', 'AIP', 'LPSO', '', 'Ponte de Sor', 'Ponte de Sor', 390,
    [['03/21', null, 1800, 30, A]], [['AFIS', 'Ponte de Sor Information', '119.805']]),
  a('Continente', 'Aeródromo', 'OA', 'LPSR', '', 'Santarém', 'Santarém', 30,
    [['05/23', 47, 1207, 25, '']], [['RDO', 'Santarém', '122.605']]),
  a('Continente', 'Aeródromo', 'OA', 'LPSC', '', 'Santa Cruz', 'Torres Vedras', 157, [], []),
  a('Continente', 'Aeródromo', 'OA', 'LPMO', '', 'Montargil', 'Mora', 380,
    [['06/24', null, 1097, 27, A]], [['RDO', 'Montargil', '123.350']]),
  a('Continente', 'Aeródromo', 'AIP', 'LPCS', 'CAT', 'Cascais', 'Cascais', 326,
    [['17/35', 164.1, 1400, 30, A]], [['TWR', 'Cascais Tower', '120.305'], ['GND', 'Cascais Ground', '121.830']]),
  a('Continente', 'Aeródromo', 'AIP', 'LPEV', '', 'Évora', 'Évora', 807,
    [['01/19', 4.3, 1300, 23, A], ['07/25', 72.6, 530, 30, 'areia']],
    [['AFIS', 'Évora Information', '122.705'], ['APP', 'Beja Approach', '130.090']]),
  a('Continente', 'Aeródromo', 'AIP', 'LPPM', 'PRM', 'Portimão', 'Portimão', 5,
    [['11/29', 107, 860, 27, A]],
    [['AFIS', 'Portimão Informação', '122.005'], ['TWR', 'Faro Tower', '120.755'], ['APP', 'Faro Approach', '119.405']]),

  // ── Continente: bases aéreas, de norte para sul ──
  a('Continente', 'Base aérea', 'OA', 'LPOV', '', 'Ovar', 'Ovar', 56,
    [['18/36', 176, 2440, 45, B]], [['TWR', 'Ovar', '122.100'], ['APP', 'Ovar', '118.600']]),
  a('Continente', 'Base aérea', 'OA', 'LPMR', '', 'Monte Real', 'Leiria', 187,
    [['18/36', 182, 2992, 45, B]], [['TWR', 'Monte Real', '122.100'], ['APP', 'Monte Real', '121.700'], ['GND', 'Monte Real', '119.725']]),
  a('Continente', 'Base aérea', 'OA', 'LPTN', '', 'Tancos', 'Vila Nova da Barquinha', 266,
    [['08/26', 77, 2295, 45, A], ['12/30', 117, 1200, 23, A]], [['TWR', 'Tancos', '122.100']]),
  a('Continente', 'Base aérea', 'OA', 'LPAR', '', 'Alverca', 'Vila Franca de Xira', 11,
    [['04/22', 33, 2990, 45, A]], [['TWR', 'Alverca', '119.225'], ['GND', 'Alverca', '138.800']]),
  a('Continente', 'Base aérea', 'OA', 'LPST', '', 'Sintra', 'Sintra', 440,
    [['14/32', 135, 1800, 40, A]], [['TWR', 'Sintra', '119.850'], ['APP', 'Sintra', '118.600'], ['GND', 'Sintra', '122.100']]),
  a('Continente', 'Base aérea', 'OA', 'LPMT', '', 'Montijo', 'Montijo', 46,
    [['01/19', 6.5, 2147, 45, A], ['07/25', 72, 2440, 45, B]], [['TWR', 'Montijo', '134.100'], ['GND', 'Montijo', '142.400']]),
];
