# App em inglês

O código, os dados salvos e as mensagens entre os jogadores ficam **em português**. A tradução acontece só quando o texto vai para a tela: assim um brasileiro e um estrangeiro na mesma partida veem o mesmo registro, cada um no seu idioma.

- `jsx-runtime.ts`: o React chama este arquivo para criar cada elemento (`jsxImportSource`). Em inglês, ele traduz o texto do elemento e os atributos `title`, `placeholder`, `aria-label`, `alt` e `label`. Em português, usa direto as funções do React.
- `tr.ts`: acha a tradução de uma frase. `index.ts`: idioma escolhido (`mesa.lang`) e `tr()` para texto fora do JSX (aviso do sistema, compartilhar, canvas).
- `touch.ts`: em tela de toque, troca "clique" por "toque" e "passe o mouse" por "segure", nos dois idiomas. Na tela, escreva sempre "clique".
- `en/`: o dicionário, um arquivo por área. Só é baixado por quem usa inglês.
- Páginas legais: `public/privacy.html` e `public/terms.html` são a tradução de `privacidade.html` e `termos.html`. Mudou uma, mude a outra.
- Avisos com o app fechado: a tradução fica em `public/sw.js`.

## Texto novo ou mudado
1. Escreva a tela em português, como sempre.
2. Rode `npm run i18n`: ele lista o que está sem inglês. Sem tradução, o texto aparece em português, nada quebra.
3. Ponha a linha no arquivo da área em `en/`.

## Chaves
- Sem emoji nem pontuação nas pontas: `🏅 Ranking:` usa a chave `Ranking`. A inicial maiúscula ou minúscula tanto faz.
- `{}` é um trecho que varia (nome, texto) e `{n}` é um número: `'Faltam {} cartas': '{} cards missing'`. Prefira `{n}` em frases curtas, para não casar com texto demais.
- Para mudar a ordem ou deixar um trecho de fora, numere na tradução: `{2} … {1}`.
- O `s` do plural vira um `{}` colado na palavra (`carta{}`), que serve para o inglês também (`card{}`).
- Mesma palavra com dois sentidos ("Entrar" na sala ou na conta): `pick('Entrar', 'Log in')` na tela.
- Texto que não pode ser traduzido (mensagem de um jogador): `translate="no"` no elemento.

## Termos do jogo
Líder = Leader, Personagem = Character, Estágio = Stage, vida = Life, lixo = trash, descansado = rested, ativo = active, nocautear = K.O., passar o turno = end turn, robô = bot.
