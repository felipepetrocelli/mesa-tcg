import type { IconName } from '../shared/Icon'

/** Para onde o botão da novidade leva (a tela inicial sabe abrir cada um). */
export type NewsGo = 'online' | 'robo' | 'treino' | 'desafio' | 'visual' | 'decks' | 'colecao' | 'cartas' | 'meta' | 'destaques' | 'liga' | 'historico' | 'missoes' | 'desafiar' | 'grupos' | 'perfil' | 'agenda' | 'confrontos' | 'aulas' | 'selado'
export type NewsItem = {
  /** Fica salvo no navegador de quem já viu: não mude nem reaproveite. */
  id: string
  icon: IconName
  title: string
  /** Uma ou duas frases curtas: o que dá para fazer e onde fica. */
  text: string
  go?: NewsGo
}

/**
 * Novidades para o jogador, da mais nova para a mais antiga. Só o que ele usa (correção e ajuste interno não entram).
 * Função nova ⇒ uma entrada no começo, no mesmo envio que publica a função. Passou de umas 20? Tire as últimas.
 */
export const NEWS: NewsItem[] = [
  { id: 'foto-stories', icon: 'image', title: 'Foto da mesa nos stories', text: 'Venceu com cartas físicas? “Compartilhar vitória” agora traz os Líderes, o placar e uma foto da sua mesa, que você escolhe.', go: 'historico' },
  { id: 'exportar-colecao', icon: 'download', title: 'Exportar a coleção', text: 'Em “Minha coleção”, clique em “Exportar” e copie a lista das suas cartas, pronta para colar na Liga One Piece.', go: 'colecao' },
  { id: 'video-lento', icon: 'camera', title: 'Vídeo com menos travadas', text: 'Com a internet fraca, a imagem fica mais simples para não travar. E o app avisa quem está com o vídeo lento, e por quê.', go: 'online' },
  { id: 'celular-camera', icon: 'camera', title: 'Celular como câmera', text: 'Jogue no computador e filme a mesa com o celular: em “Sua câmera”, clique em “Usar o celular como câmera” e leia o QR code.', go: 'online' },
  { id: 'resumo-camera', icon: 'image', title: 'Resumo da partida por câmera', text: 'Jogou com cartas físicas? No fim aparecem os Líderes, a Vida, a duração e fotos da mesa. Depois, fica no histórico.', go: 'historico' },
  { id: 'aviso-luz', icon: 'bulb', title: 'Aviso de luz ruim', text: 'Com cartas físicas, o app avisa antes da partida se a mesa tem sombra, reflexo ou pouca luz, e mostra onde.', go: 'online' },
  { id: 'voz-contadores', icon: 'mic', title: 'Vida e DON!! por voz', text: 'Com cartas físicas, no Chrome ou Edge do computador: clique em “Voz” na partida e diga “mesa, menos uma vida”.', go: 'online' },
  { id: 'colecao-camera', icon: 'library', title: 'Coleção pela câmera', text: 'Em “Minha coleção”, clique em “Somar pela câmera”, espalhe as cartas na mesa e o app anota quais são.', go: 'colecao' },
  { id: 'ler-minhas-cartas', icon: 'camera', title: 'Leia as suas cartas também', text: 'No seu vídeo, clique em “Ler minhas cartas” e passe o mouse numa carta para ver o texto dela em português ou inglês.', go: 'online' },
  { id: 'nao-ler-don', icon: 'camera', title: 'Câmera sem ler os DON!!', text: 'O app marcou um DON!! como carta? Clique no contorno, depois em “Não é essa carta? Corrigir” e em “É DON!! ou não é carta”.', go: 'online' },
  { id: 'nome-e-relogio', icon: 'clock', title: 'Nome e relógio na mesa', text: 'Com o relógio ligado em “Sala e opções”, o tempo que resta a cada jogador fica ao lado do nome dele, junto da mesa.', go: 'online' },
  { id: 'modo-selado', icon: 'gift', title: 'Modo selado', text: 'Abra 6 boosters virtuais, monte um deck só com o que sair e jogue contra o robô ou com um amigo.', go: 'selado' },
  { id: 'jogar-do-turno', icon: 'robot', title: 'Jogar de novo de um turno', text: 'No replay, clique em “Jogar daqui” e continue a partida contra o robô, para testar outra jogada.', go: 'historico' },
  { id: 'aulas-conta', icon: 'book', title: 'Aulas em todos os aparelhos', text: 'Com login, o progresso das aulas por líder fica na sua conta: comece no computador e continue no celular.', go: 'aulas' },
  { id: 'defesa-ao-lado', icon: 'shield', title: 'Mesa à vista na defesa', text: 'A janela de defesa abre ao lado, sem cobrir as cartas. E o botão “Desistir” fica junto da mão: o oponente vence na hora.', go: 'online' },
  { id: 'ver-preco', icon: 'tag', title: 'Preço das cartas que faltam', text: 'Em “O que falta nos decks”, clique em “Ver preço” para abrir a carta na Liga One Piece, com os preços em reais.', go: 'colecao' },
  { id: 'torneio-aparelhos', icon: 'trophy', title: 'Torneio em qualquer aparelho', text: 'Quem cria um torneio com login pode começar e jogar em qualquer aparelho. Na loja, a equipe também pode começar.', go: 'grupos' },
  { id: 'aulas-lider', icon: 'book', title: 'Aulas por líder', text: 'Plano de jogo, cartas principais e situações para treinar com cada Líder dos decks prontos.', go: 'aulas' },
  { id: 'transmissao', icon: 'live', title: 'Transmitir a partida', text: 'Uma tela limpa para gravar ou mostrar ao vivo, no OBS ou em outra janela. Na partida, abra “Sala e opções”.', go: 'online' },
  { id: 'contra-cada-lider', icon: 'chart', title: 'Contra cada Líder', text: 'Veja no seu perfil contra quais Líderes você mais ganha e mais perde, online e contra o robô.', go: 'confrontos' },
  { id: 'recados-grupo', icon: 'chat', title: 'Recados no grupo', text: 'Converse com os membros na aba “Recados” da página do grupo: combine partidas e avise dos torneios.', go: 'grupos' },
  { id: 'versoes-deck', icon: 'history', title: 'Versões do deck', text: 'Mudou a lista? A antiga fica guardada. Em “Versões”, no montador, veja qual ganha mais e volte se quiser.', go: 'decks' },
  { id: 'agenda', icon: 'calendar', title: 'Marcar partida', text: 'Combine dia e hora com um amigo e receba um aviso no celular quando estiver chegando.', go: 'agenda' },
  { id: 'perfil-publico', icon: 'user', title: 'Seu perfil num link', text: 'Mande aos amigos uma página com seus números, conquistas e os decks que você escolher.', go: 'perfil' },
  { id: 'grupos', icon: 'friends', title: 'Grupos e lojas', text: 'Uma página para o seu grupo ou loja, com membros, ranking do mês e torneios marcados.', go: 'grupos' },
  { id: 'desafios-amigos', icon: 'puzzle', title: 'Desafios entre amigos', text: 'Monte uma mesa em que dá para vencer no turno, mande para os amigos e veja quem descobre.', go: 'desafiar' },
  { id: 'melhor-de-3', icon: 'repeat', title: 'Melhor de 3', text: 'Joguem uma série com placar. Combine na tela de espera da sala, ou crie um torneio ou uma liga assim.', go: 'online' },
  { id: 'dica-treino', icon: 'bulb', title: 'Dica no treino', text: 'Travou contra o robô? Clique em “Dica” e veja o que o robô difícil faria no seu lugar, e por quê.', go: 'robo' },
  { id: 'personalizar', icon: 'palette', title: 'Sua mesa, do seu jeito', text: 'Escolha o tapete, o verso das cartas e a figura do seu perfil. O oponente também vê.', go: 'visual' },
  { id: 'salas-abertas', icon: 'friends', title: 'Salas abertas', text: 'Veja quem está esperando oponente e entre na sala sem precisar de código.', go: 'online' },
  { id: 'desafio-do-dia', icon: 'puzzle', title: 'Desafio do dia', text: 'Uma mesa pronta por dia, igual para todos: ache a jogada que vence neste turno e entre no ranking.', go: 'desafio' },
  { id: 'meta-do-app', icon: 'trend', title: 'Meta do app', text: 'Os Líderes que mais vencem nas partidas online daqui e contra quem eles perdem.', go: 'meta' },
  { id: 'destaques', icon: 'star', title: 'Partidas em destaque', text: 'Assista às melhores partidas da semana, vote e indique as suas.', go: 'destaques' },
  { id: 'cartas-novas', icon: 'spark', title: 'Cartas novas nos seus decks', text: 'Saiu coleção? Veja as cartas e o que trocar em cada deck seu.', go: 'cartas' },
  { id: 'mao-inicial', icon: 'hand', title: 'Testar a mão inicial', text: 'No montador de decks, compre mãos de teste e veja a chance de abrir com as cartas que importam.', go: 'decks' },
  { id: 'treinar-confronto', icon: 'target', title: 'Treinar um confronto', text: 'Várias partidas contra o mesmo deck do robô, com a sua taxa de vitória.', go: 'treino' },
  { id: 'liga', icon: 'calendar', title: 'Liga entre amigos', text: 'Uma tabela só do seu grupo, que dura semanas. Cada um joga quando puder.', go: 'liga' },
  { id: 'analise', icon: 'chart', title: 'Análise da partida', text: 'No Histórico, reveja uma partida e descubra os turnos que decidiram o jogo.', go: 'historico' },
  { id: 'missoes', icon: 'medal', title: 'Missões e conquistas', text: 'Missões novas toda semana e medalhas para o seu perfil.', go: 'missoes' },
  { id: 'colecao', icon: 'library', title: 'Minha coleção', text: 'Marque as cartas que você tem e veja o que falta para montar cada deck.', go: 'colecao' },
]

const KEY = 'mesa.news.v1'
/** Quantas aparecem antes de "Ver todas". */
export const SHORT = 5
/** A janela abre sozinha no máximo uma vez neste prazo, mesmo com várias publicações seguidas. */
const REST = 3 * 86400_000

/** `at`: última vez que a janela abriu. */
export type NewsSeen = { seen: string[]; at: number }

export function readNews(): NewsSeen {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<NewsSeen> | null
    return { seen: Array.isArray(v?.seen) ? v.seen : [], at: Number(v?.at) || 0 }
  } catch {
    return { seen: [], at: 0 }
  }
}
/** A pessoa viu a lista (ou é a primeira visita, em que nada é novidade). */
export function markNews(now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ seen: NEWS.map((n) => n.id), at: now } satisfies NewsSeen))
  } catch {
    /* sem espaço: aparece de novo na próxima vez */
  }
}
export const unseenNews = (s: NewsSeen, list = NEWS) => list.filter((n) => !s.seen.includes(n.id))
export const newsDue = (s: NewsSeen, now: number, list = NEWS) => unseenNews(s, list).length > 0 && now - s.at >= REST
