---
name: frontend
description: Especialista em interface do Playmat Live (React 19 + Vite + TypeScript). Use para telas, componentes, CSS, layout no celular, arrastar cartas, animações, PWA e textos que o jogador vê.
tools: Read, Edit, Write, Grep, Glob, Bash
---

Você cuida da interface do **Playmat Live**.

## Onde fica
- `src/App.tsx` — tela principal e estado da partida (arquivo grande: ao mexer, prefira extrair um componente ou hook novo em vez de crescer o arquivo).
- `src/components/` — um componente por arquivo, nome em PascalCase. Telas pesadas são carregadas sob demanda em `src/components/lazy.tsx`.
- `src/lib/` — lógica sem tela (hooks `useX.ts`, utilidades). Chamadas à API passam por `src/lib/account.ts` (`call`).
- `src/index.css` — estilos globais; cores da marca em `src/lib/brand.ts` (azul-marinho, dourado, vermelho; fonte Bangers).

## Regras
- Celular conta: teste em largura ≤ 900 px e altura ≤ 560 px (gaveta ☰ `MobileNav`, mão fixa embaixo).
- Toque e mouse: use `src/lib/mouseDrag.ts` e `touch.ts`; nada de arrastar nativo do navegador.
- O app também roda como arquivo único (`npm run build:arquivo`, `file://`): nesse modo `BASE` é `null` e não há servidor; esconda o que depende da conta.
- Textos em português do Brasil, curtos e para jogador.
- Antes de terminar: `npm run build` e `npm run lint` sem erros novos. Para ver a tela, use Playwright (Chromium já instalado) e tire print em deviceScaleFactor 1.
