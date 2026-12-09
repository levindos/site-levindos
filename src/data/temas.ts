// Lista única de temas do site.
// Para acrescentar um tema: adiciona uma linha aqui e cria a pasta src/pages/<slug>/.
// O menu e a página inicial leem esta lista automaticamente.

export interface Tema {
  slug: string;      // nome da pasta e do endereço: /slug/
  titulo: string;
  descricao: string;
  icone: string;     // emoji simples
  estado: 'ativo' | 'em-breve';
}

export const temas: Tema[] = [
  { slug: 'meteorologia',   titulo: 'Meteorologia',    descricao: 'Previsão, avisos IPMA e radar.',                    icone: '🌦️', estado: 'em-breve' },
  { slug: 'protecao-civil', titulo: 'Proteção Civil',  descricao: 'Ocorrências, risco de incêndio e contactos úteis.', icone: '🚒', estado: 'em-breve' },
  { slug: 'aeroportos',     titulo: 'Aeroportos',      descricao: 'Fichas, METAR/TAF e frequências.',                  icone: '🛬', estado: 'em-breve' },
  { slug: 'aviacao',        titulo: 'Aviação',         descricao: 'Tráfego aéreo em tempo real e glossário.',          icone: '✈️', estado: 'em-breve' },
  { slug: 'espaco',         titulo: 'Espaço',          descricao: 'Lançamentos, ISS e clima espacial.',                icone: '🚀', estado: 'em-breve' },
  { slug: 'radio',          titulo: 'Rádio VHF/UHF',   descricao: 'Frequências, bandas e repetidores.',                icone: '📻', estado: 'em-breve' },
  { slug: 'mapa-astral',    titulo: 'Mapa Astral',     descricao: 'Carta natal e posições planetárias.',               icone: '✨', estado: 'em-breve' },
  { slug: 'notas',          titulo: 'Notas',           descricao: 'Guias, links e informação útil.',                   icone: '📚', estado: 'em-breve' },
];

export const getTema = (slug: string) => temas.find((t) => t.slug === slug)!;
