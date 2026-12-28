# Site Levindos

Site pessoal feito com [Astro](https://astro.build) + [Tailwind CSS](https://tailwindcss.com), publicado no Cloudflare.

## Como está organizado

```
src/
├─ data/temas.ts          ← lista de temas (menu e página inicial leem daqui)
├─ layouts/Base.astro     ← esqueleto comum: cabeçalho, menu, rodapé
├─ components/            ← peças partilhadas
├─ pages/
│  ├─ index.astro         ← página inicial
│  └─ <tema>/             ← um módulo por tema; mexer num não afeta os outros
└─ styles/global.css
worker/index.js           ← intermediário para fontes que o browser não pode pedir (/api/*)
public/                   ← imagens e ícones
```

## Acrescentar um tema novo

1. Adicionar uma linha em `src/data/temas.ts`.
2. Criar a pasta `src/pages/<slug>/` com um `index.astro`.

## Comandos

| Comando           | O que faz                                  |
|-------------------|--------------------------------------------|
| `npm install`     | Instala as dependências                    |
| `npm run dev`     | Site local em `http://localhost:4321`      |
| `npm run build`   | Gera o site final em `dist/`               |
| `npx wrangler dev` | Serve `dist/` com o worker (avisos e radar), depois do build |

## Publicação

O Cloudflare (Workers com ficheiros estáticos) está ligado a este repositório: cada alteração no ramo `main` publica o site automaticamente.
Definições: build `npm run build`, deploy `npx wrangler deploy`. A configuração está em `wrangler.jsonc` (o nome do projeto tem de ser `levindos`).
