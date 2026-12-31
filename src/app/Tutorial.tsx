import { G, PLAYABLE } from '../games'
import { ONE_PIECE } from '../games/current'
import { SMOOTH } from '../shared/motion'
import { DIGITAL_ON } from '../shared/digital'
import { Icon } from '../shared/Icon'
import { useEffect, useState } from 'react'

import type { HomeTab } from './HomeNav'

export type TutStep = { title: string; text: string; sel?: string; /** Tela inicial: a parte onde `sel` está. */ tab?: HomeTab }

/** Passo a passo: uma caixa com o texto e a parte da tela destacada. */
export function Tutorial({ steps, onStep, onClose, id }: { steps: TutStep[]; /** Antes de destacar: a tela mostra a parte do passo. */ onStep?: (s: TutStep) => void; onClose: () => void; id: string }) {
  const [i, setI] = useState(0)
  const st = steps[i]
  const [below, setBelow] = useState(true)
  useEffect(() => {
    onStep?.(st)
    let el: HTMLElement | null = null
    // Espera a tela trocar de parte antes de procurar o que destacar.
    const t = setTimeout(() => {
      el = st.sel ? document.querySelector<HTMLElement>(st.sel) : null
      if (!el) return setBelow(true)
      el.classList.add('tut-hi')
      el.scrollIntoView({ block: 'center', behavior: SMOOTH })
      const r = el.getBoundingClientRect()
      setBelow(r.top + r.height / 2 < innerHeight / 2)
    })
    return () => {
      clearTimeout(t)
      el?.classList.remove('tut-hi')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st])
  const close = () => {
    localStorage.setItem(`mesa.tut.${id}`, '1')
    onClose()
  }
  return (
    <div className={`tut ${below ? 'bottom' : 'top'}`} role="dialog">
      <div className="tut-n">
        {i + 1} / {steps.length}
      </div>
      <strong className="tut-title">{st.title}</strong>
      <p className="tut-text">{st.text}</p>
      <div className="row tut-btns">
        <button onClick={close}>Fechar</button>
        <span className="spacer" />
        <button disabled={i === 0} onClick={() => setI(i - 1)}>
          <Icon name="prev" size={16} /> Anterior
        </button>
        {i < steps.length - 1 ? (
          <button className="primary" onClick={() => setI(i + 1)}>
            Próximo <Icon name="next" size={16} />
          </button>
        ) : (
          <button className="primary" onClick={close}>
            Entendi, vamos jogar!
          </button>
        )}
      </div>
    </div>
  )
}
export const tutSeen = (id: string) => localStorage.getItem(`mesa.tut.${id}`) === '1'

const DIGITAL_LOBBY_STEPS: TutStep[] = [
  { title: 'Bem-vindo ao Playmat Live', text: 'Aqui você joga One Piece Card Game pela internet: com as suas cartas físicas na câmera ou com um deck virtual na tela. Também dá para treinar contra o robô e montar torneios com os amigos.' },
  { title: '1 · Seu nome', sel: '.lp-prep', tab: 'jogar', text: 'Digite o nome que os outros vão ver. Se você entrar na sua conta (no alto da tela), o nome da conta já vem preenchido.' },
  { title: '2 · Como você vai jogar', sel: '.mode-pick', text: '"Cartas físicas": aponte a câmera para o seu playmat e o app reconhece as cartas. "Deck virtual": as cartas ficam na tela e as regras e efeitos correm sozinhos.' },
  { title: '3 · Seu deck', sel: '.lp-deck', text: 'Escolha o deck aqui. Em "Meus decks" você monta o seu ou importa um deck de outro site. Os "Decks prontos" do meta já estão na lista.' },
  { title: 'Jogar online', sel: '.lp-online', text: '"Criar sala" gera um código para mandar ao seu amigo; ele digita o código e clica em "Entrar". "Partida rápida" acha alguém para jogar agora e vale pontos no ranking quando os dois estão com login. Em "Salas abertas" você vê quem está esperando e entra com um toque.' },
  { title: 'Treinar', sel: '.lp-train', tab: 'treinar', text: '"Contra o robô": partida completa contra o computador, com nível Fácil, Normal ou Difícil. "Treinar um confronto": várias partidas contra o mesmo deck, com a sua taxa de vitória. "Prática solo": você joga pelos dois lados e pode voltar jogadas. A partida fica guardada: se fechar a aba, clique em "Continuar" na próxima vez.' },
  { title: 'Nunca jogou One Piece TCG?', sel: '.lp-guided', tab: 'treinar', text: 'Comece pela "Primeira partida guiada": uma partida curta contra o robô, com o deck já escolhido e uma dica em cada jogada.' },
  { title: 'Torneio, ranking e histórico', sel: '.lp-more', tab: 'competir', text: '"Torneio entre amigos": crie a sala, mande o link e complete as vagas com robôs se quiser. "Ranking e perfil": pontos da partida rápida. "Histórico": reveja partidas e veja estatísticas por deck.' },
  { title: 'Sua conta', sel: '.lp-account', tab: 'perfil', text: 'Entre na conta para guardar seus decks na nuvem, usar em qualquer aparelho e aparecer no ranking.' },
]

const CAM_LOBBY_STEPS: TutStep[] = [
  { title: 'Bem-vindo ao Playmat Live', text: `Aqui você joga ${G.name} pela internet com as suas cartas físicas: aponte a câmera para o playmat, e o seu oponente vê a sua mesa.` },
  ...(PLAYABLE.length > 1 ? [{ title: 'Qual jogo', sel: '.game-pick', tab: 'jogar' as const, text: 'Escolha aqui o seu jogo. Decks, coleção, marcadores e regras mudam junto; o que você guardou nos outros jogos continua lá.' }] : []),
  { title: '1 · Seu nome', sel: '#lp-name', tab: 'jogar', text: 'Digite o nome que os outros vão ver. Se você entrar na sua conta (em "Perfil"), o nome da conta já vem preenchido.' },
  { title: '2 · Seu deck', sel: '.lp-deck', tab: 'jogar', text: 'Em "Meus decks", monte a lista do deck que está na sua mesa ou importe de outro site, e escolha aqui. A câmera do oponente procura primeiro as cartas dessa lista.' },
  { title: '3 · Sua câmera', sel: '.lp-cam', tab: 'jogar', text: 'Aponte a câmera de cima para o playmat, com boa luz e sem reflexo nos sleeves. O "Assistente de câmera" ajuda a encaixar a mesa na imagem.' },
  { title: 'Jogar online', sel: '.lp-online', tab: 'jogar', text: '"Criar sala" gera um código para mandar ao seu amigo; ele digita o código e clica em "Entrar". "Partida rápida" acha alguém para jogar agora e vale pontos no ranking quando os dois estão com login. Em "Salas abertas" você vê quem está esperando e entra com um toque.' },
  { title: 'Competir', sel: '.lp-more', tab: 'competir', text: 'Torneios, ligas e grupos com os amigos, o ranking da partida rápida e as missões da semana.' },
  { title: 'Seu perfil', sel: '.lp-account', tab: 'perfil', text: 'Aqui ficam o histórico, as anotações e o visual da sua mesa. Entre na conta para guardar seus decks na nuvem, usar em qualquer aparelho e aparecer no ranking.' },
]
export const LOBBY_STEPS = DIGITAL_ON ? DIGITAL_LOBBY_STEPS : CAM_LOBBY_STEPS

/** Partida com cartas físicas. */
export const CAM_STEPS: TutStep[] = [
  { title: 'As duas mesas', text: 'Em cima fica a mesa do oponente; embaixo, a sua, como ele vê. Clique numa carta reconhecida no vídeo para ver os dados dela e o link da carta oficial.' },
  { title: 'Quem começa', sel: '.game-float', text: 'Clique em "Jogar dados": quem tirar o maior escolhe quem começa. Depois, cada um compra a mão inicial na própria mesa.' },
  ONE_PIECE
    ? { title: 'Vida e DON!!', sel: '.my-cam .half-head', text: 'Ajuste a Vida e os DON!! nos contadores ao lado do seu nome: o oponente vê na hora. Os DON!! do turno entram sozinhos quando a sua vez começa.' }
    : { title: G.counters[0].label, sel: '.my-cam .half-head', text: 'O contador fica ao lado do seu nome: mude o seu quando precisar, e o oponente vê na hora.' },
  ONE_PIECE
    ? { title: 'Marcadores', text: 'Efeito que muda o poder? Escolha um marcador no painel e clique na carta, na sua mesa ou na do oponente.' }
    : { title: 'Marcadores', text: 'Escolha um marcador no painel e clique na carta, na sua mesa ou na do oponente. Os dois veem o marcador em cima dela.' },
  { title: 'Passar o turno', sel: '.turnbar', text: 'Quando terminar, clique em "Passar turno". O oponente recebe um aviso.' },
  { title: 'Fim da partida', sel: '.mp-end', text: 'Perdeu? Clique em "Desistir" para o resultado ficar registrado. Se fechar a aba sem querer, abra o site de novo e clique em "Voltar à partida".' },
]

export const GAME_STEPS: TutStep[] = [
  { title: 'O tabuleiro', text: 'Em cima fica o oponente; embaixo, você. A sua mão fica na parte de baixo da tela e só você vê. Antes de tudo, os dados decidem quem começa; depois cada um compra a mão inicial.' },
  { title: 'Líder e vidas', sel: '.my-half .a-leader', text: 'O Líder é a sua carta principal. A cada ataque que passa no Líder, você perde 1 vida (a carta de vida vai para a mão). Sem vidas e levando mais um ataque, você perde. Efeitos que viram a vida para cima mostram a carta aos dois; dois cliques numa vida sua viram a carta.' },
  { title: 'Personagens', sel: '.my-half .a-chars', text: 'Até 5 Personagens em campo. Com o campo cheio, solte a carta nova em cima de um Personagem para trocar (o antigo vai para o lixo).' },
  { title: 'DON!!', sel: '.my-half .a-cost', text: 'DON!! paga o custo das cartas. Você ganha 2 por turno (1 no primeiro turno de quem começa). Dar um DON!! a uma carta (arraste ou "+1 DON!!") soma +1000 de poder no seu turno.' },
  { title: 'Jogar uma carta', sel: '.my-half .vhand', text: 'Clique na carta da mão para ver o que dá para fazer, dê duplo clique para jogar ou arraste para o campo. No celular, segure a carta um instante e arraste. O app só mostra as jogadas permitidas e paga o DON!! sozinho.' },
  { title: 'Atacar', sel: '.my-half .a-leader', text: 'Clique no Líder ou num Personagem ativo e em "Atacar"; depois clique no alvo: o Líder do oponente ou um Personagem descansado. Ninguém ataca no primeiro turno de cada um.' },
  { title: 'Defender', text: 'Quando o oponente ataca, a defesa tem 2 etapas: 1) bloquear com um [Blocker] (botão Bloquear na carta) e 2) usar counters da mão e eventos [Counter]. O oponente vê em destaque o que você usou.' },
  { title: 'Efeitos', text: 'Efeitos de [On Play], [When Attacking], [On K.O.] e outros abrem uma janela: o que é obrigatório acontece sozinho e o que é opcional ("you may", "up to") pergunta antes. Cartas com efeito para usar mostram o botão "Ativar".' },
  { title: 'Passar o turno', sel: '.solo-turn, .turnbar', text: 'Quando terminar, clique em "Passar turno". No turno seguinte tudo desvira, você compra 1 carta e ganha DON!! automaticamente.' },
  { title: 'Dicas', text: 'O registro mostra tudo o que aconteceu (passe o mouse no nome da carta para vê-la). Na Prática solo, as setas voltam jogadas. Os botões do painel ligam o microfone e os sons e mandam reações rápidas ao oponente; em "Sala e opções" ficam o código da sala, a câmera e o relógio. No celular, o botão de três riscos abre o painel. Se fechar a aba sem querer, abra o site de novo e clique em "Voltar à partida". Bom jogo!' },
]
