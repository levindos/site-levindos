// /api/atrasos: aeroportos com atrasos ou limitações agora. Corre no servidor (src/worker.ts).
//   europa → medidas de tráfego em vigor hoje, do portal público da Eurocontrol. Traz horas e motivo, mas não minutos de atraso.
//   eua    → atrasos médios em minutos, paragens e fechos, da FAA.
// Uma fonte que falhe vem a null e a outra continua a aparecer.
import { abrirPortal, deBase64, paraBase64 } from '../aviacao/_nop';

export interface Limitacao {
  icao: string; sentido: 'chegadas' | 'partidas' | 'chegadas e partidas';
  de: number; ate: number; motivo: string; nota: string;
}
export interface Atraso {
  iata: string; nome: string; lat: number; lon: number;
  tipo: 'atraso' | 'paragem' | 'fecho';
  sentido: '' | 'chegadas' | 'partidas';
  minutos: number | null; maximo: number | null;
  de: number | null; ate: number | null; motivo: string;
}
export interface RespostaAtrasos {
  europa: { hora: number; lista: Limitacao[] } | null;
  eua: { hora: number; lista: Atraso[] } | null;
}

const MIN = 60_000;

// ── Eurocontrol ──
// Se a Eurocontrol mudar de versão, esta assinatura pode deixar de servir; a nova vê-se nos pedidos da página «ANM» do portal.
const ANM = 'B2D4FD795DAE57DAE3ABEFAEE6F76897';
interface Medida { nota: string; id: string; motivo: string; estado: number; descricao: string; ate: number | null; de: number | null }

/** A resposta GWT lê-se do fim para o princípio; um número negativo repete um objeto já lido. */
export function lerMedidas(resposta: string): Medida[] {
  if (!resposta.startsWith('//OK')) throw new Error('resposta não reconhecida');
  const d = JSON.parse(resposta.slice(4)) as unknown[];
  const tabela = d.at(-3) as string[], fluxo = d.slice(0, -3), objetos: unknown[] = [];
  const num = () => {
    const x = fluxo.pop();
    if (typeof x !== 'number') throw new Error('formato mudou');
    return x;
  };
  const texto = () => { const i = num(); return i > 0 ? tabela[i - 1] : ''; };
  const objeto = (): unknown => {
    const i = num();
    if (i === 0) return null;
    if (i < 0) return objetos[-i - 1];
    const tipo = tabela[i - 1], k = objetos.push(null) - 1;
    let v: unknown;
    if (tipo.startsWith('java.util.Date')) v = deBase64(String(fluxo.pop()));
    else if (tipo.includes('.FlightLevel/')) v = num();
    else if (tipo.startsWith('[L')) v = Array.from({ length: num() }, objeto);
    else if (tipo.includes('$Regulation/')) {
      const nota = texto(); objeto(); objeto(); texto();
      const id = texto(); objeto();
      const motivo = texto(); num();
      const estado = num(), descricao = texto(), ate = objeto() as number | null, de = objeto() as number | null;
      v = { nota, id, motivo, estado, descricao, ate, de } satisfies Medida;
    } else if (tipo.includes('.AnmResultSet/')) v = objeto();
    else throw new Error('formato mudou');
    return objetos[k] = v;
  };
  const lista = objeto();
  if (!Array.isArray(lista)) throw new Error('formato mudou');
  return lista as Medida[];
}

/** Só as medidas de um aeroporto: o resto são setores do espaço aéreo e desvios de rota. */
export function doAeroporto(m: Medida): Limitacao | null {
  if (!m.de || !m.ate || m.estado === 1 || /^(FL|RR)\d/.test(m.id)) return null;
  // «LPPTA29A»: aeroporto, chegadas (A), partidas (D) ou tudo (G, X), dia, letra
  const id = m.id.match(/^([A-Z]{4})([ADGX])\d\d[A-Z]?$/);
  const texto = m.descricao.match(/^([A-Z]{4})\b[^\n/]*\b(?:ARRIVALS?|DEPARTURES?)\b/) ?? m.descricao.match(/^(?:ARR|DEP) ([A-Z]{4})\b/);
  const icao = texto?.[1] ?? id?.[1];
  if (!icao) return null;
  const chega = /\bARR/.test(m.descricao), parte = /\bDEP(?!S:)/.test(m.descricao);
  const sentido = chega !== parte ? (chega ? 'chegadas' : 'partidas')
    : !chega && id?.[2] === 'A' ? 'chegadas' : !chega && id?.[2] === 'D' ? 'partidas' : 'chegadas e partidas';
  return { icao, sentido, de: m.de, ate: m.ate, motivo: m.motivo, nota: m.nota.replace(/\s+/g, ' ').trim() };
}

async function lerEuropa() {
  const { rpc, versao } = await abrirPortal();
  const agora = Date.now(), dia = 1440 * MIN, hoje = Math.floor(agora / dia) * dia, sitio = `/gateway/spec/${versao}`;
  const r = await rpc('anm', ANM, 'anm.detached.AnmService', 'getAnms',
    ['eurocontrol.cfmu.cua.portal.common.main.ClientPortalContext/3867874825', `/PUBPORTAL${sitio}`, sitio,
      'eurocontrol.cfmu.cua.portal.common.main.viewmanager.ViewScope/2010989164'],
    `1|5|5|0|0|${paraBase64(agora)}|A|6|0|${paraBase64(hoje)}|7|8|1|`, 'AnmModule');
  const lista = lerMedidas(r).map(doAeroporto).filter((x) => x !== null && x.ate > agora) as Limitacao[];
  return { hora: agora, lista: lista.sort((a, b) => a.de - b.de) };
}

// ── FAA ──
type Campo = Record<string, unknown> | null | undefined;
const numero = (x: unknown) => { const n = typeof x === 'number' ? x : parseFloat(String(x ?? '')); return isFinite(n) ? n : null; };
const quando = (x: unknown) => { const n = Date.parse(String(x ?? '')); return isFinite(n) ? n : null; };
/** «1 hour and 15 minutes» → 75 */
export function minutos(x: unknown): number | null {
  const s = String(x ?? ''), h = s.match(/(\d+) hour/), m = s.match(/(\d+) min/);
  return h || m ? Number(h?.[1] ?? 0) * 60 + Number(m?.[1] ?? 0) : null;
}

/** «DLY 0700-1415»: fecha só a essas horas (UTC). */
export function fechadoAgora(texto: string, agora: number) {
  const m = texto.match(/\bDLY (\d\d)(\d\d)-(\d\d)(\d\d)/);
  if (!m) return true;
  const [a, b] = [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])], t = Math.floor(agora / MIN) % 1440;
  return a <= b ? t >= a && t < b : t >= a || t < b;
}

export function lerFaa(eventos: Record<string, unknown>[], agora: number): Atraso[] {
  const lista: Atraso[] = [];
  for (const e of eventos) {
    const lat = numero(e.latitude), lon = numero(e.longitude);
    if (lat === null || lon === null) continue;
    const juntar = (x: Omit<Atraso, 'iata' | 'nome' | 'lat' | 'lon'>) => {
      if (x.ate === null || x.ate > agora) lista.push({ iata: String(e.airportId), nome: String(e.airportLongName ?? e.airportId), lat, lon, ...x });
    };
    const fecho = e.airportClosure as Campo, paragem = e.groundStop as Campo, espera = e.groundDelay as Campo;
    // «TO …» fecha só a certos voos, não o aeroporto
    if (fecho && !/^(TO|EXC)\b/.test(String(fecho.text ?? '')) && fechadoAgora(String(fecho.text ?? ''), agora)) {
      juntar({ tipo: 'fecho', sentido: '', minutos: null, maximo: null, de: quando(fecho.startTime), ate: quando(fecho.endTime), motivo: '' });
    }
    if (paragem) juntar({ tipo: 'paragem', sentido: 'chegadas', minutos: null, maximo: null, de: quando(paragem.startTime), ate: quando(paragem.endTime), motivo: String(paragem.impactingCondition ?? '') });
    if (espera) juntar({ tipo: 'atraso', sentido: 'chegadas', minutos: numero(espera.avgDelay), maximo: numero(espera.maxDelay), de: quando(espera.startTime), ate: quando(espera.endTime), motivo: String(espera.impactingCondition ?? '') });
    for (const [campo, sentido] of [['arrivalDelay', 'chegadas'], ['departureDelay', 'partidas']] as const) {
      const a = e[campo] as Campo, v = a?.arrivalDeparture as Campo;
      if (a) juntar({ tipo: 'atraso', sentido, minutos: minutos(v?.min) ?? numero(a.averageDelay), maximo: minutos(v?.max), de: null, ate: null, motivo: String(a.reason ?? '') });
    }
  }
  return lista;
}

async function lerEua() {
  const r = await fetch('https://nasstatus.faa.gov/api/airport-events', {
    headers: { 'user-agent': 'atrasos-proxy/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`erro ${r.status}`);
  const eventos = await r.json();
  if (!Array.isArray(eventos)) throw new Error('resposta inválida');
  return { hora: Date.now(), lista: lerFaa(eventos, Date.now()) };
}

// ── resposta ──
// Guarda cada fonte 5 minutos. Se deixar de responder, serve a última leitura durante uma hora, no máximo.
function guardar<T extends { hora: number }>(ler: () => Promise<T>) {
  let ultimo: T | null = null, tentou = 0;
  return async () => {
    if (Date.now() - tentou >= 5 * MIN) {
      try { ultimo = await ler(); tentou = Date.now(); }
      catch { tentou = Date.now() - 4 * MIN; }      // volta a tentar daqui a um minuto
    }
    return ultimo && Date.now() - ultimo.hora < 60 * MIN ? ultimo : null;
  };
}
const europa = guardar(lerEuropa), eua = guardar(lerEua);

export async function atrasos() {
  const [a, b] = await Promise.all([europa(), eua()]);
  return new Response(JSON.stringify({ europa: a, eua: b } satisfies RespostaAtrasos), {
    status: a || b ? 200 : 502,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': a && b ? 'public, max-age=120' : 'no-store' },
  });
}
