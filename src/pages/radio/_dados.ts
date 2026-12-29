// Canais e tons da página Rádio. Para corrigir ou acrescentar um uso, basta mexer aqui.

/** 156.8 → «156,800» */
export const mhz = (f: number, casas = 3) => f.toFixed(casas).replace('.', ',');

// ── VHF marítimo ────────────────────────────────────────────────────────────
// Usos: plano nacional de comunicações em VHF (Portaria n.º 630/2002, retificada pela Declaração n.º 26-D/2002).
// Frequências: seguem uma regra fixa do Regulamento das Radiocomunicações (apêndice 18), por isso são calculadas.
//   S = simplex, navio e costa na mesma frequência
//   N = simplex, só entre navios
//   D = duplex, a costa emite 4,6 MHz acima do navio
type Modo = 'S' | 'N' | 'D';
export interface CanalVhf { canal: string; navio: number | null; costa: number | null; modo: Modo | 'dados'; uso: string; destaque?: 'socorro' | 'recreio'; }

const USOS_VHF: [number, Modo, string, CanalVhf['destaque']?][] = [
  [1, 'D', 'Autoridade portuária'],
  [2, 'D', 'Novas tecnologias'],
  [3, 'D', 'Novas tecnologias'],
  [4, 'D', 'Novas tecnologias'],
  [5, 'D', 'Novas tecnologias; autoridade portuária'],
  [6, 'N', 'Entre navios; também navios e aeronaves em busca e salvamento'],
  [7, 'D', 'Marinha'],
  [8, 'S', 'Entre navios; manobra de navios'],
  [9, 'S', 'Navegação de recreio', 'recreio'],
  [10, 'S', 'Manobra de navios'],
  [11, 'S', 'Comunicações com entidades oficiais'],
  [12, 'S', 'Chamada comum de porto'],
  [13, 'S', 'Segurança da navegação'],
  [14, 'S', 'Autoridade portuária: pilotagem'],
  [15, 'S', 'Comunicações internas a bordo (máximo 1 W)'],
  [16, 'S', 'Socorro, urgência, segurança e chamada', 'socorro'],
  [17, 'S', 'Comunicações internas a bordo (máximo 1 W)'],
  [18, 'D', 'Controlo de tráfego marítimo (VTS) portuário'],
  [19, 'D', 'Sistema da Autoridade Marítima'],
  [20, 'D', 'Operações portuárias'],
  [21, 'D', 'GNR (Brigada Fiscal)'],
  [22, 'D', 'Controlo de tráfego marítimo (VTS)'],
  [23, 'D', 'Correspondência pública'],
  [24, 'D', 'Correspondência pública'],
  [25, 'D', 'Correspondência pública'],
  [26, 'D', 'Correspondência pública'],
  [27, 'D', 'Correspondência pública'],
  [28, 'D', 'Correspondência pública'],
  [60, 'D', 'Autoridade portuária'],
  [61, 'D', 'Novas tecnologias'],
  [62, 'D', 'Novas tecnologias'],
  [63, 'D', 'Novas tecnologias'],
  [64, 'D', 'Novas tecnologias; escolas de formação náutica'],
  [65, 'D', 'Novas tecnologias'],
  [66, 'D', 'GNR (Brigada Fiscal)'],
  [67, 'S', 'Busca e salvamento; combate à poluição'],
  [68, 'S', 'Controlo de tráfego marítimo (VTS) portuário'],
  [69, 'S', 'Controlo de tráfego marítimo (VTS) costeiro'],
  [70, 'S', 'Chamada seletiva digital (DSC): alertas de socorro. Não usar para voz', 'socorro'],
  [71, 'S', 'Manobra de navios'],
  [72, 'N', 'Pesca, entre navios'],
  [73, 'S', 'Controlo de tráfego marítimo (VTS) portuário'],
  [74, 'S', 'Controlo de tráfego marítimo (VTS) portuário'],
  [75, 'N', 'Operações portuárias (máximo 1 W)'],
  [76, 'N', 'Entre navios (máximo 1 W)'],
  [77, 'S', 'Controlo de tráfego marítimo (VTS) costeiro'],
  [78, 'D', 'Manobra de navios'],
  [79, 'D', 'Controlo de tráfego marítimo (VTS) costeiro'],
  [80, 'D', 'Controlo de tráfego marítimo (VTS) portuário'],
  [81, 'D', 'Apoio a navios'],
  [82, 'D', 'Marinha'],
  [83, 'D', 'Correspondência pública'],
  [84, 'D', 'Apoio a navios'],
  [85, 'D', 'Correspondência pública'],
  [86, 'D', 'Correspondência pública'],
  [87, 'S', 'Identificação automática de navios (AIS) local'],
  [88, 'S', 'Identificação automática de navios (AIS) local'],
];

export const VHF: CanalVhf[] = [
  ...USOS_VHF.map(([n, modo, uso, destaque]): CanalVhf => {
    const navio = n < 60 ? 156.05 + (n - 1) * 0.05 : 156.025 + (n - 60) * 0.05;
    return { canal: String(n).padStart(2, '0'), navio, costa: modo === 'D' ? navio + 4.6 : modo === 'S' ? navio : null, modo, uso, destaque };
  }),
  { canal: 'AIS 1', navio: 161.975, costa: 161.975, modo: 'dados', uso: 'Identificação automática de navios (AIS)' },
  { canal: 'AIS 2', navio: 162.025, costa: 162.025, modo: 'dados', uso: 'Identificação automática de navios (AIS)' },
];

// ── PMR446 ──────────────────────────────────────────────────────────────────
// Usos por costume: lista da APROSOC (20/09/2025) e Plano 3-3-3. Nenhum é oficial.
const USOS_PMR: Record<number, string> = {
  1: 'Crianças',
  3: 'Plano 3-3-3, sem tom',
  4: 'Sapadores e vigias florestais',
  7: 'Montanha e natureza, com o tom 7 (85,4 Hz)',
  9: 'APROSOC, proteção civil (tom 206,5 Hz; sem tom em catástrofes)',
  12: 'ANARPT, domingos de manhã',
  16: 'Grupo PMR446 Portugal',
};
export const PMR = Array.from({ length: 16 }, (_, i) => ({ canal: i + 1, f: 446.00625 + i * 0.0125, uso: USOS_PMR[i + 1] ?? '' }));

/** Tons CTCSS em Hz: o primeiro é o tom 1, o último o 38. */
export const CTCSS = [
  67.0, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0, 103.5, 107.2, 110.9, 114.8, 118.8, 123.0, 127.3,
  131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 162.2, 167.9, 173.8, 179.9, 186.2, 192.8, 203.5, 210.7, 218.1, 225.7, 233.6, 241.8, 250.3,
];

/** Os 83 códigos DCS normalizados: o primeiro é o número 39 nos rádios com 121 tons, o último o 121. */
export const DCS = (
  '023 025 026 031 032 043 047 051 054 065 071 072 073 074 114 115 116 125 131 132 134 143 152 155 156 162 165 172 174 205 ' +
  '223 226 243 244 245 251 261 263 265 271 306 311 315 331 343 346 351 364 365 371 411 412 413 423 431 432 445 464 465 466 ' +
  '503 506 516 532 546 565 606 612 624 627 631 632 654 662 664 703 712 723 731 732 734 743 754'
).split(' ');

// ── CB (banda do cidadão) ───────────────────────────────────────────────────
// Entre os canais 22 e 26 a ordem das frequências não é seguida: o 23 fica acima do 24 e do 25. É mesmo assim.
const FREQ_CB = [
  26.965, 26.975, 26.985, 27.005, 27.015, 27.025, 27.035, 27.055, 27.065, 27.075,
  27.085, 27.105, 27.115, 27.125, 27.135, 27.155, 27.165, 27.175, 27.185, 27.205,
  27.215, 27.225, 27.255, 27.235, 27.245, 27.265, 27.275, 27.285, 27.295, 27.305,
  27.315, 27.325, 27.335, 27.345, 27.355, 27.365, 27.375, 27.385, 27.395, 27.405,
];
// Só o 9 e o 11 estão nas regras da ANACOM; os outros são costume (mesmas listas do PMR446).
const USOS_CB: Record<number, string> = {
  3: 'Plano 3-3-3, em AM ou USB',
  9: 'Socorro, urgência e segurança',
  10: 'Camionistas, em AM',
  11: 'Chamada',
  22: 'Camionistas na Margem Sul, em AM',
  23: 'Camionistas na zona Centro, em AM',
  31: 'Camionistas em todo o país, em AM',
  34: 'Muita atividade em todo o país, em LSB',
};
export const CB = FREQ_CB.map((f, i) => ({ canal: i + 1, f, uso: USOS_CB[i + 1] ?? '', oficial: i + 1 === 9 || i + 1 === 11 }));
