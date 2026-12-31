/**
 * Mapa de TODAS as chaves do KV (binding DB). Mudar um formato aqui muda o que já está salvo
 * em produção: crie uma chave nova e migre, nunca reaproveite o nome com outro formato.
 * Com o Supabase ligado, só o temporário continua aqui (veja db/open.ts).
 * Chave nova com dado de uma conta ⇒ apague-a também em db/erase.ts ("Apagar minha conta").
 */
export const K = {
  dbMode: 'db:mode', // onde ficam os dados permanentes (db/open.ts)
  user: (u: string) => `user:${u}`, // User (conta e senha)
  session: (token: string) => `session:${token}`, // nome da conta; expira em 60 dias
  sessionsSince: (u: string) => `since:${u}`, // troca de senha: sessões criadas antes desta hora (ms) não valem mais; expira em 60 dias
  resetCode: (u: string) => `reset:${u}`, // hash do código temporário que o admin gerou (24 h, uso único)
  loginFails: (u: string) => `fails:${u}`, // tentativas erradas (15 min)
  profile: (u: string) => `profile:${u}`, // Profile (vitórias, pontos, últimas partidas)
  goals: (u: string) => `goals:${u}`, // GoalState (conquistas e missões da semana), em shared/goals.ts
  ranking: 'ranking', // RankRow[] geral (top 100)
  seasonRanking: (season: string) => `ranking:${season}`, // RankRow[] do mês
  champions: 'champions', // Champ[] (top 3 de cada temporada)
  decks: (u: string) => `decks:${u}`, // decks salvos da conta (JSON livre do app)
  deckInbox: (u: string) => `dinbox:${u}`, // SharedDeck[] recebidos (30 dias)
  collection: (u: string) => `coll:${u}`, // Collection (cartas que o jogador tem)
  friends: (u: string) => `friends:${u}`, // string[]
  blocks: (u: string) => `blocks:${u}`, // Block[] (jogadores bloqueados), em shared/reports.ts
  versus: (loser: string, winner: string) => `versus:${loser}:${winner}`, // Losses: derrotas de uma conta para um amigo (só quem perdeu escreve)
  versusPrefix: 'versus:',
  feedback: (at: number, rnd: string) => `fb:${String(9e15 - at).padStart(16, '0')}:${rnd}`, // ordem: mais novo primeiro
  feedbackPrefix: 'fb:',
  feedbackSeen: (u: string) => `fbseen:${u}`,
  replay: (id: string) => `replay:${id}`, // partida compartilhada (180 dias)
  photo: (id: string) => `photo:${id}`, // foto do perfil (JPEG em base64); a conta e a aprovação ficam na tabela looks
  highlight: (id: string) => `hl:${id}`, // replay de uma partida em destaque (8 dias esperando a autorização, depois 180); o resumo fica no Supabase
  riftbound: 'riftbound:cards', // cartas de Riftbound da API oficial, com a hora em que foram buscadas (worker/routes/riftbound.ts)
  learned: 'learned:shared', // correções do reconhecimento
  rate: (kind: string, who: string) => `${kind}:${who}`, // limites por hora (rprate, lrnrate, fbrate, errrate, invrate, dsrate, rcrate, lgrate, denrate, blkrate, phrate, hlrate, mtrate, grrate, grpush, chrate)
  oauthState: (s: string) => `oauth:${s}`, // login social em andamento (10 min)
  social: (provider: string, sub: string) => `social:${provider}:${sub}`, // conta ligada à rede social
  pushUser: (u: string) => `push:user:${u}`, // aparelhos da conta para avisos (120 dias)
  backup: (id: string) => `backup:${id}`, // cópia do Supabase (services/backup.ts), id = <hora ms>:<tipo>; 14 dias
  backupInfo: 'backupinfo', // BackupInfo: como foi o último backup
  erased: (u: string) => `erased:${u}`, // hora (ms) em que a conta foi apagada, para um backup antigo não trazê-la de volta; 14 dias
  // Outras de push (worker/services/push.ts): vapid, push:cid:<navegador>, pin:<hash>
} as const
