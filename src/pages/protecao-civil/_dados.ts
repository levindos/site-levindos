// Dados fixos do módulo de proteção civil: estados, categorias, classes de perigo e concelhos.

export type Categoria = 'rural' | 'fogo' | 'acidente' | 'tempo' | 'outra';

/** Categoria → [nome, cor do ponto]. «rural» são os incêndios que o Fogos.pt mostra no mapa. */
export const CATEGORIAS: Record<Categoria, [string, string]> = {
  rural: ['Incêndios rurais e queimas', '#ff4d2e'],
  fogo: ['Outros incêndios', '#ff9a5c'],
  acidente: ['Acidentes', '#f2c037'],
  tempo: ['Mau tempo e vias', '#6cb6ff'],
  outra: ['Outras', '#b39ddb'],
};

// Estado da ANEPC (sem acentos, só letras e números) → [texto, fundo, letra, fase]
// fase: 0 = no terreno, 1 = a sair, 2 a 4 = a acabar
export const ESTADOS: Record<string, [string, string, string, number]> = {
  'em curso': ['Em curso', '#b81e1f', '#ffffff', 0],
  'chegada ao to': ['Chegada ao local', '#b81e1f', '#ffffff', 0],
  'despacho de 1 alerta': ['1.º alerta', '#ff6e02', '#1b1b1b', 1],
  'despacho': ['Despacho', '#ff6e02', '#1b1b1b', 1],
  'em resolucao': ['Em resolução', '#6abf59', '#1b1b1b', 2],
  'vigilancia': ['Vigilância', '#6abf59', '#1b1b1b', 3],
  'conclusao': ['Em conclusão', '#bdbdbd', '#1b1b1b', 4],
  'em conclusao': ['Em conclusão', '#bdbdbd', '#1b1b1b', 4],
};
export const ESTADOS_FECHADOS = ['encerrada', 'falso alarme', 'falso alerta'];

// Códigos de natureza da ANEPC
const RURAL = [3101, 3103, 3105, 3109, 3111, 4335];
const FOGO = [2201, 2203, 2301, 2303, 2305, 2307, 3107, 3201, 3203];
const TEMPO = [2419, 3301, 3309, 3313, 3315, 3317, 3319, 3321, 3329, 4305, 4339];
const PALAVRAS_TEMPO = ['inunda', 'arvore', 'limpeza de via', 'movimento de massa', 'desliz', 'cheia',
  'queda de estrutura', 'rede eletrica', 'redes eletricas', 'perigo de queda', 'galgamento'];
const PALAVRAS_ACIDENTE = ['acidente', 'atropel', 'colis', 'despiste', 'capot', 'abalroamento', 'choque', 'queda de aeronave'];

export function categoria(cod: number, natureza: string): Categoria {
  const t = chave(natureza), tem = (lista: string[]) => lista.some((p) => t.includes(p));
  if (RURAL.includes(cod)) return 'rural';
  if (FOGO.includes(cod) || (cod >= 2101 && cod <= 2129) || t.includes('incend')) return 'fogo';
  if (TEMPO.includes(cod) || tem(PALAVRAS_TEMPO)) return 'tempo';
  return tem(PALAVRAS_ACIDENTE) ? 'acidente' : 'outra';
}

/** Classe de perigo de incêndio rural do IPMA (1 a 5) → [nome, cor, cor da letra] */
export const PERIGO: Record<number, [string, string, string]> = {
  1: ['Reduzido', '#4caf50', '#111111'],
  2: ['Moderado', '#f2d037', '#111111'],
  3: ['Elevado', '#ff9a1f', '#111111'],
  4: ['Muito elevado', '#e5383b', '#ffffff'],
  5: ['Máximo', '#8e1b3a', '#ffffff'],
};

/** Nome sem acentos, em minúsculas e só com letras e números, para comparar. */
export const chave = (s: unknown) =>
  String(s ?? '').replace(/[ºª]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Concelhos do continente por distrito, NA ORDEM DO CÓDIGO OFICIAL (DICO): a posição do distrito e a do
// concelho dão o código que o IPMA usa (Aveiro é o 01 e Águeda o 0101). Não reordenar.
export const CONCELHOS: Record<string, string> = {
  'Aveiro':
    'Águeda|Albergaria-a-Velha|Anadia|Arouca|Aveiro|Castelo de Paiva|Espinho|Estarreja|' +
    'Santa Maria da Feira|Ílhavo|Mealhada|Murtosa|Oliveira de Azeméis|Oliveira do Bairro|Ovar|' +
    'São João da Madeira|Sever do Vouga|Vagos|Vale de Cambra',
  'Beja':
    'Aljustrel|Almodôvar|Alvito|Barrancos|Beja|Castro Verde|Cuba|Ferreira do Alentejo|Mértola|Moura|' +
    'Odemira|Ourique|Serpa|Vidigueira',
  'Braga':
    'Amares|Barcelos|Braga|Cabeceiras de Basto|Celorico de Basto|Esposende|Fafe|Guimarães|' +
    'Póvoa de Lanhoso|Terras de Bouro|Vieira do Minho|Vila Nova de Famalicão|Vila Verde|Vizela',
  'Bragança':
    'Alfândega da Fé|Bragança|Carrazeda de Ansiães|Freixo de Espada à Cinta|Macedo de Cavaleiros|' +
    'Miranda do Douro|Mirandela|Mogadouro|Torre de Moncorvo|Vila Flor|Vimioso|Vinhais',
  'Castelo Branco':
    'Belmonte|Castelo Branco|Covilhã|Fundão|Idanha-a-Nova|Oleiros|Penamacor|Proença-a-Nova|Sertã|' +
    'Vila de Rei|Vila Velha de Ródão',
  'Coimbra':
    'Arganil|Cantanhede|Coimbra|Condeixa-a-Nova|Figueira da Foz|Góis|Lousã|Mira|Miranda do Corvo|' +
    'Montemor-o-Velho|Oliveira do Hospital|Pampilhosa da Serra|Penacova|Penela|Soure|Tábua|' +
    'Vila Nova de Poiares',
  'Évora':
    'Alandroal|Arraiolos|Borba|Estremoz|Évora|Montemor-o-Novo|Mora|Mourão|Portel|Redondo|' +
    'Reguengos de Monsaraz|Vendas Novas|Viana do Alentejo|Vila Viçosa',
  'Faro':
    'Albufeira|Alcoutim|Aljezur|Castro Marim|Faro|Lagoa|Lagos|Loulé|Monchique|Olhão|Portimão|' +
    'São Brás de Alportel|Silves|Tavira|Vila do Bispo|Vila Real de Santo António',
  'Guarda':
    'Aguiar da Beira|Almeida|Celorico da Beira|Figueira de Castelo Rodrigo|Fornos de Algodres|' +
    'Gouveia|Guarda|Manteigas|Mêda|Pinhel|Sabugal|Seia|Trancoso|Vila Nova de Foz Côa',
  'Leiria':
    'Alcobaça|Alvaiázere|Ansião|Batalha|Bombarral|Caldas da Rainha|Castanheira de Pêra|' +
    'Figueiró dos Vinhos|Leiria|Marinha Grande|Nazaré|Óbidos|Pedrógão Grande|Peniche|Pombal|' +
    'Porto de Mós',
  'Lisboa':
    'Alenquer|Arruda dos Vinhos|Azambuja|Cadaval|Cascais|Lisboa|Loures|Lourinhã|Mafra|Oeiras|Sintra|' +
    'Sobral de Monte Agraço|Torres Vedras|Vila Franca de Xira|Amadora|Odivelas',
  'Portalegre':
    'Alter do Chão|Arronches|Avis|Campo Maior|Castelo de Vide|Crato|Elvas|Fronteira|Gavião|Marvão|' +
    'Monforte|Nisa|Ponte de Sor|Portalegre|Sousel',
  'Porto':
    'Amarante|Baião|Felgueiras|Gondomar|Lousada|Maia|Marco de Canaveses|Matosinhos|' +
    'Paços de Ferreira|Paredes|Penafiel|Porto|Póvoa de Varzim|Santo Tirso|Valongo|Vila do Conde|' +
    'Vila Nova de Gaia|Trofa',
  'Santarém':
    'Abrantes|Alcanena|Almeirim|Alpiarça|Benavente|Cartaxo|Chamusca|Constância|Coruche|' +
    'Entroncamento|Ferreira do Zêzere|Golegã|Mação|Rio Maior|Salvaterra de Magos|Santarém|Sardoal|' +
    'Tomar|Torres Novas|Vila Nova da Barquinha|Ourém',
  'Setúbal':
    'Alcácer do Sal|Alcochete|Almada|Barreiro|Grândola|Moita|Montijo|Palmela|Santiago do Cacém|' +
    'Seixal|Sesimbra|Setúbal|Sines',
  'Viana do Castelo':
    'Arcos de Valdevez|Caminha|Melgaço|Monção|Paredes de Coura|Ponte da Barca|Ponte de Lima|Valença|' +
    'Viana do Castelo|Vila Nova de Cerveira',
  'Vila Real':
    'Alijó|Boticas|Chaves|Mesão Frio|Mondim de Basto|Montalegre|Murça|Peso da Régua|Ribeira de Pena|' +
    'Sabrosa|Santa Marta de Penaguião|Valpaços|Vila Pouca de Aguiar|Vila Real',
  'Viseu':
    'Armamar|Carregal do Sal|Castro Daire|Cinfães|Lamego|Mangualde|Moimenta da Beira|Mortágua|Nelas|' +
    'Oliveira de Frades|Penalva do Castelo|Penedono|Resende|Santa Comba Dão|São João da Pesqueira|' +
    'São Pedro do Sul|Sátão|Sernancelhe|Tabuaço|Tarouca|Tondela|Vila Nova de Paiva|Viseu|Vouzela',
};
export const DISTRITOS = Object.keys(CONCELHOS);

const doisDigitos = (n: number) => String(n).padStart(2, '0');
/** Todos os concelhos com o seu código. */
export const LISTA_CONCELHOS = DISTRITOS.flatMap((distrito, i) =>
  CONCELHOS[distrito].split('|').map((nome, j) => ({ nome, distrito, dico: doisDigitos(i + 1) + doisDigitos(j + 1) })));
