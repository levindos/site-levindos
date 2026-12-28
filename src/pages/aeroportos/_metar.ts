// Lê um METAR em código e explica-o em português. Não vai à rede: recebe o texto e devolve frases.

export interface Metar {
  resumo: string;               // uma linha: «14 °C · vento 15 km/h de noroeste»
  linhas: [string, string][];   // [assunto, explicação]
}

const ROSA = ['norte', 'nor-nordeste', 'nordeste', 'lés-nordeste', 'leste', 'lés-sueste', 'sueste', 'su-sueste',
  'sul', 'su-sudoeste', 'sudoeste', 'oés-sudoeste', 'oeste', 'oés-noroeste', 'noroeste', 'nor-noroeste'];
const SETORES: Record<string, string> = {
  N: 'norte', NE: 'nordeste', E: 'leste', SE: 'sueste', S: 'sul', SW: 'sudoeste', W: 'oeste', NW: 'noroeste',
};
const FENOMENOS: Record<string, string> = {
  DZ: 'chuvisco', RA: 'chuva', SN: 'neve', SG: 'neve em grãos', PL: 'grânulos de gelo', GR: 'granizo',
  GS: 'granizo miúdo', IC: 'cristais de gelo', UP: 'precipitação não identificada',
  BR: 'neblina', FG: 'nevoeiro', HZ: 'bruma seca', FU: 'fumo', DU: 'poeira', SA: 'areia', VA: 'cinza vulcânica',
  SQ: 'borrasca', FC: 'tromba ou tornado', PO: 'remoinhos de poeira', SS: 'tempestade de areia', DS: 'tempestade de poeira',
};
const DESCRITORES: Record<string, string> = {
  MI: 'baixo', BC: 'em bancos', PR: 'parcial', DR: 'levantado junto ao chão', BL: 'levantado pelo vento', FZ: 'com congelação',
};
const NUVENS: Record<string, string> = {
  FEW: 'poucas nuvens', SCT: 'nuvens dispersas', BKN: 'céu muito nublado', OVC: 'céu encoberto',
};
const TEMPO = /^(\+|-|VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)*)((?:DZ|RA|SN|SG|PL|GR|GS|IC|UP|BR|FG|HZ|FU|DU|SA|VA|SQ|FC|PO|SS|DS)*)$/;

const milhares = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const maiuscula = (s: string) => s[0].toUpperCase() + s.slice(1);
const decimal = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const juntar = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] ?? '');

function distancia(m: number) {
  if (m >= 9999) return '10 km ou mais';
  return m >= 5000 ? `${decimal(m / 1000)} km` : `${milhares(m)} m`;
}

/** «-SHRA» → «aguaceiros de chuva fracos»; null quando o grupo não é de tempo presente. */
export function tempoPresente(g: string): string | null {
  const m = TEMPO.exec(g);
  if (!m || !(m[2] || m[3])) return null;
  const desc = m[2].match(/../g) ?? [], fen = (m[3].match(/../g) ?? []).map((f) => FENOMENOS[f]);
  const forca = m[1] === '+' ? 'forte' : m[1] === '-' ? 'fraca' : '';
  let texto = juntar(fen);
  if (desc.includes('SH')) {
    texto = `aguaceiros${fen.length ? ` de ${texto}` : ''}${forca ? (forca === 'forte' ? ' fortes' : ' fracos') : ''}`;
  } else if (desc.includes('TS')) {
    texto = `trovoada${fen.length ? ` com ${texto}` : ''}${forca ? ` (precipitação ${forca})` : ''}`;
  } else {
    const extra = desc.map((d) => DESCRITORES[d]).filter(Boolean).join(' ');
    texto = [texto, extra].filter(Boolean).join(' ') + (forca ? `, intensidade ${forca}` : '');
  }
  return m[1] === 'VC' ? `${texto} nas proximidades` : texto;
}

export function lerMetar(codigo: string): Metar {
  const grupos = codigo.replace(/=\s*$/, '').trim().split(/\s+/);
  const linhas: [string, string][] = [], tempo: string[] = [], recente: string[] = [], nuvens: string[] = [];
  const resumo: string[] = [];
  let vento = '', ventoCurto = '', visibilidade = '', temperatura = '', orvalho = '', pressao = '', tendencia = '', corte = '';
  let cavok = false;
  const pistas: string[] = [];

  for (let i = 0; i < grupos.length; i++) {
    const g = grupos[i];
    let m: RegExpExecArray | null;
    if (g === 'RMK') break;
    if (/^(NOSIG|BECMG|TEMPO)$/.test(g)) {
      tendencia ||= g === 'NOSIG' ? 'Sem alterações importantes nas próximas 2 horas'
        : `${g === 'BECMG' ? 'Mudança gradual' : 'Mudanças temporárias'} nas próximas 2 horas: ${
          grupos.slice(i + 1).join(' ').split(/ RMK| BECMG| TEMPO/)[0]} (em código)`;
      break;
    }
    if ((m = /^(\d{3}|VRB|\/{3})P?(\d{2,3})(?:GP?(\d{2,3}))?(KT|MPS)$/.exec(g))) {
      const nos = (v: string) => Number(v) * (m![4] === 'MPS' ? 1.944 : 1), kmh = (v: string) => Math.round(nos(v) * 1.852);
      if (!Number(m[2])) { vento = 'Sem vento'; ventoCurto = 'sem vento'; continue; }
      const de = m[1] === 'VRB' ? 'de direção variável' : m[1][0] === '/' ? 'de direção desconhecida'
        : `de ${ROSA[Math.round(Number(m[1]) / 22.5) % 16]}`;
      vento = `${maiuscula(de)}${/\d/.test(m[1]) ? ` (${m[1]}°)` : ''}, ${kmh(m[2])} km/h (${Math.round(nos(m[2]))} nós)` +
        (m[3] ? `, rajadas de ${kmh(m[3])} km/h (${Math.round(nos(m[3]))} nós)` : '');
      ventoCurto = `vento ${kmh(m[2])} km/h ${de}`;
    } else if ((m = /^(\d{3})V(\d{3})$/.exec(g))) {
      vento += `, a variar entre ${m[1]}° e ${m[2]}°`;
    } else if (g === 'CAVOK') {
      cavok = true;
    } else if ((m = /^(\d{4})(NDV)?$/.exec(g)) && !visibilidade) {
      visibilidade = distancia(Number(m[1]));
    } else if ((m = /^(\d{4})(N|NE|E|SE|S|SW|W|NW)$/.exec(g))) {
      visibilidade += `${visibilidade ? ', ' : ''}${distancia(Number(m[1]))} para ${SETORES[m[2]]}`;
    } else if ((m = /^([PM])?(?:(\d+)|(\d)\/(\d+))SM$/.exec(g))) {
      const inteiro = /^\d$/.test(grupos[i - 1]) && m[3] ? Number(grupos[i - 1]) : 0;
      const milhas = m[2] ? Number(m[2]) : inteiro + Number(m[3]) / Number(m[4]);
      visibilidade = `${m[1] === 'P' ? 'mais de ' : m[1] === 'M' ? 'menos de ' : ''}${distancia(Math.min(milhas * 1609, 9999))}`;
    } else if ((m = /^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V([PM])?(\d{4}))?(FT)?\/?([UDN])?$/.exec(g))) {
      const v = (s: string) => milhares(Number(s) * (m![6] ? 0.3048 : 1));
      const sinal = (s?: string) => (s === 'P' ? 'mais de ' : s === 'M' ? 'menos de ' : '');
      pistas.push(`pista ${m[1]}: ${sinal(m[2])}${v(m[3])} m${m[5] ? ` a ${sinal(m[4])}${v(m[5])} m` : ''}` +
        (m[7] === 'U' ? ', a melhorar' : m[7] === 'D' ? ', a piorar' : ''));
    } else if ((m = /^(FEW|SCT|BKN|OVC)(\d{3}|\/{3})(CB|TCU|\/{3})?$/.exec(g))) {
      nuvens.push(NUVENS[m[1]] + (m[2][0] === '/' ? '' : ` a ${milhares(Number(m[2]) * 30.48)} m (${milhares(Number(m[2]) * 100)} pés)`) +
        (m[3] === 'CB' ? ', cumulonimbos' : m[3] === 'TCU' ? ', cúmulos de grande desenvolvimento' : ''));
    } else if ((m = /^VV(\d{3}|\/{3})$/.exec(g))) {
      nuvens.push(`céu invisível${m[1][0] === '/' ? '' : `, visibilidade vertical de ${milhares(Number(m[1]) * 30.48)} m`}`);
    } else if (/^(NSC|NCD|SKC|CLR)$/.test(g)) {
      nuvens.push(g === 'NSC' ? 'sem nuvens significativas' : g === 'SKC' ? 'céu limpo' : 'nenhuma nuvem detetada');
    } else if ((m = /^(M?\d{2})\/(M?\d{2}|\/\/)?$/.exec(g))) {
      const graus = (s: string) => `${Number(s.replace('M', '-')) || 0} °C`.replace('-', '−');
      temperatura = graus(m[1]);
      if (m[2] && m[2] !== '//') orvalho = graus(m[2]);
    } else if ((m = /^([QA])(\d{4})$/.exec(g))) {
      pressao ||= `${m[1] === 'Q' ? Number(m[2]) : Math.round(Number(m[2]) * 0.338639)} hPa`;
    } else if (/^WS$/.test(g)) {
      const resto = grupos.slice(i + 1).join(' '), p = /^(?:R(?:WY)?(\d{2}[LCR]?)|ALL RWY)/.exec(resto);
      if (p) { corte = p[1] ? `Na pista ${p[1]}` : 'Em todas as pistas'; i += p[1] ? 1 : 2; }
    } else if (/^RE[A-Z]{2,}$/.test(g)) {
      const t = tempoPresente(g.slice(2));
      if (t) recente.push(t);
    } else if (i > 1) {
      const t = tempoPresente(g);
      if (t) tempo.push(t);
    }
  }

  if (cavok) {
    visibilidade = '10 km ou mais';
    nuvens.push('sem nuvens abaixo de 1\u00a0500 m (5\u00a0000 pés)');
  }
  if (temperatura) resumo.push(temperatura);
  if (ventoCurto) resumo.push(ventoCurto);
  if (tempo.length) resumo.push(tempo[0]);

  if (vento) linhas.push(['Vento', vento]);
  if (visibilidade) linhas.push(['Visibilidade', maiuscula(visibilidade)]);
  if (pistas.length) linhas.push(['Visibilidade na pista', maiuscula(pistas.join('; '))]);
  if (tempo.length) linhas.push(['Tempo', maiuscula(juntar(tempo))]);
  if (nuvens.length) linhas.push(['Nuvens', maiuscula(nuvens.join('; '))]);
  if (temperatura) linhas.push(['Temperatura', temperatura]);
  if (orvalho) linhas.push(['Ponto de orvalho', orvalho]);
  if (pressao) linhas.push(['Pressão (QNH)', pressao]);
  if (recente.length) linhas.push(['Há pouco', maiuscula(juntar(recente))]);
  if (corte) linhas.push(['Corte de vento', corte]);
  if (tendencia) linhas.push(['Tendência', tendencia]);
  return { resumo: resumo.join(' · '), linhas };
}
