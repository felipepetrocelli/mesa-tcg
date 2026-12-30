/**
 * Conquistas e missões semanais: as regras, sem tela nem banco.
 * O site usa para quem joga sem conta; o servidor (worker/routes/goals.ts) usa para quem tem login.
 * O progresso inteiro sai das partidas terminadas, aplicadas uma a uma em `applyMatches`.
 */

export type BotLevel = 'easy' | 'normal' | 'hard'
/** Uma partida terminada. `level` só existe contra o robô. */
export type GoalMatch = { id: string; at: number; kind: 'online' | 'robo'; won: boolean; leader: string; turns: number; level?: BotLevel }

/** Contadores que as missões da semana olham (zeram toda segunda-feira). */
export type WeekState = {
  /** Segunda-feira da semana, em Brasília (ex.: 2026-12-21). */
  id: string
  games: number
  wins: number
  online: number
  onlineWins: number
  hard: number
  turns: number
  streak: number
  best: number
  days: string[]
  leaders: string[]
  /** Missões já cumpridas. */
  done: string[]
}
export type GoalState = {
  games: number
  wins: number
  online: number
  onlineWins: number
  hardWins: number
  streak: number
  best: number
  days: number
  lastDay: string
  /** Líderes diferentes com que já venceu. */
  leaders: string[]
  fastWin: boolean
  longWin: boolean
  /** Semanas com todas as missões cumpridas: total, seguidas e a última. */
  weeks: number
  weekStreak: number
  lastWeek: string
  week: WeekState
  /** Conquistas ganhas e quando. */
  got: Record<string, number>
  /** Últimas partidas já contadas (a mesma partida pode chegar duas vezes). */
  seen: string[]
}

const DAY = 86400_000
const MAX_SEEN = 600
/** Partida rápida demais contra o robô não conta (começar e já vencer/perder só para somar). */
const MIN_BOT_TURNS = 3
/** Semana em que as missões começaram: partidas de antes contam só para as conquistas. */
export const FIRST_WEEK = '2026-12-21'

/** Dia em Brasília (ex.: 2026-12-22). */
export const dayOf = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10)
/** Segunda-feira da semana, em Brasília. */
export function weekOf(t: number) {
  const d = new Date(`${dayOf(t)}T12:00:00Z`)
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10)
}
const prevWeek = (id: string) => new Date(Date.parse(`${id}T12:00:00Z`) - 7 * DAY).toISOString().slice(0, 10)
/** Hora em que a semana acaba (segunda-feira seguinte, 0h em Brasília). */
export const weekEnd = (id: string) => Date.parse(`${id}T03:00:00Z`) + 7 * DAY

export const emptyWeek = (id: string): WeekState => ({ id, games: 0, wins: 0, online: 0, onlineWins: 0, hard: 0, turns: 0, streak: 0, best: 0, days: [], leaders: [], done: [] })
export const emptyGoals = (): GoalState => ({
  games: 0, wins: 0, online: 0, onlineWins: 0, hardWins: 0, streak: 0, best: 0, days: 0, lastDay: '',
  leaders: [], fastWin: false, longWin: false, weeks: 0, weekStreak: 0, lastWeek: '', week: emptyWeek(''), got: {}, seen: [],
})

export type Mission = { id: string; icon: string; text: string; goal: number; value: (w: WeekState) => number }
const M = (id: string, icon: string, text: string, goal: number, value: Mission['value']): Mission => ({ id, icon, text, goal, value })

/**
 * Três missões por semana, uma de cada lista: jogar, vencer e variar.
 * O rodízio usa a posição na lista: troque uma missão no mesmo lugar. O id fica salvo: não reaproveite.
 */
const POOLS: Mission[][] = [
  [
    M('jogar5', '🃏', 'Termine 5 partidas', 5, (w) => w.games),
    M('dias3', '📅', 'Jogue em 3 dias diferentes', 3, (w) => w.days.length),
    M('turnos60', '⏳', 'Some 60 turnos jogados', 60, (w) => w.turns),
    M('jogar7', '🃏', 'Termine 7 partidas', 7, (w) => w.games),
  ],
  [
    M('vencer3', '🏆', 'Vença 3 partidas', 3, (w) => w.wins),
    M('seguidas2', '🔥', 'Vença 2 partidas seguidas', 2, (w) => w.best),
    M('vencer4', '🏆', 'Vença 4 partidas', 4, (w) => w.wins),
  ],
  [
    M('lideres2', '👑', 'Jogue com 2 líderes diferentes', 2, (w) => w.leaders.length),
    M('online1', '🌐', 'Termine 1 partida online', 1, (w) => w.online),
    M('vencerOnline1', '⚔️', 'Vença 1 partida online', 1, (w) => w.onlineWins), // era 'dificil2' (robô difícil)
    M('lideres3', '👑', 'Jogue com 3 líderes diferentes', 3, (w) => w.leaders.length),
    M('online2', '🌐', 'Termine 2 partidas online', 2, (w) => w.online),
  ],
]
/** Missões da semana: as mesmas para todo mundo, trocando em rodízio. */
export function missionsOf(week: string): Mission[] {
  const n = Math.max(0, Math.round((Date.parse(`${week}T12:00:00Z`) - Date.parse(`${FIRST_WEEK}T12:00:00Z`)) / (7 * DAY)))
  return POOLS.map((p) => p[n % p.length])
}

export type Achievement = { id: string; icon: string; name: string; text: string; goal: number; value: (s: GoalState) => number; /** Não dá mais para ganhar: só aparece para quem já tem. */ retired?: boolean }
const A = (id: string, icon: string, name: string, text: string, goal: number, value: Achievement['value']): Achievement => ({ id, icon, name, text, goal, value })

/** Conquistas, na ordem da tela. O id fica salvo na conta: não mude nem reaproveite. */
export const ACHIEVEMENTS: Achievement[] = [
  A('partida1', '⛵', 'Içar velas', 'Termine sua primeira partida', 1, (s) => s.games),
  A('partida10', '🧭', 'Rumo certo', 'Termine 10 partidas', 10, (s) => s.games),
  A('partida50', '🗺️', 'Navegante', 'Termine 50 partidas', 50, (s) => s.games),
  A('partida200', '🌊', 'Senhor dos mares', 'Termine 200 partidas', 200, (s) => s.games),
  A('vitoria1', '🥉', 'Primeira vitória', 'Vença uma partida', 1, (s) => s.wins),
  A('vitoria10', '🥈', 'Tripulação forte', 'Vença 10 partidas', 10, (s) => s.wins),
  A('vitoria50', '🥇', 'Capitão temido', 'Vença 50 partidas', 50, (s) => s.wins),
  A('vitoria100', '🏆', 'Lenda viva', 'Vença 100 partidas', 100, (s) => s.wins),
  A('online1', '🌐', 'Mar aberto', 'Termine uma partida online', 1, (s) => s.online),
  A('online10', '⚔️', 'Duelista', 'Vença 10 partidas online', 10, (s) => s.onlineWins),
  A('online50', '🛡️', 'Mestre dos duelos', 'Vença 50 partidas online', 50, (s) => s.onlineWins),
  { ...A('dificil1', '🤖', 'Mais que a máquina', 'Vença o robô difícil', 1, (s) => s.hardWins), retired: true },
  { ...A('dificil10', '⚙️', 'Pesadelo dos robôs', 'Vença o robô difícil 10 vezes', 10, (s) => s.hardWins), retired: true },
  A('seguidas3', '🔥', 'Embalado', 'Vença 3 partidas seguidas', 3, (s) => s.best),
  A('seguidas7', '☄️', 'Imparável', 'Vença 7 partidas seguidas', 7, (s) => s.best),
  A('lideres3', '👑', 'Versátil', 'Vença com 3 líderes diferentes', 3, (s) => s.leaders.length),
  A('lideres10', '🎭', 'Mil faces', 'Vença com 10 líderes diferentes', 10, (s) => s.leaders.length),
  A('rapida', '⚡', 'Relâmpago', 'Vença até o turno 10', 1, (s) => Number(s.fastWin)),
  A('longa', '🐢', 'Guerra de paciência', 'Vença uma partida de 25 turnos ou mais', 1, (s) => Number(s.longWin)),
  A('dias7', '📅', 'Freguês da mesa', 'Jogue em 7 dias diferentes', 7, (s) => s.days),
  A('dias30', '🏝️', 'Morador da ilha', 'Jogue em 30 dias diferentes', 30, (s) => s.days),
  A('semana1', '🎯', 'Missão cumprida', 'Complete as missões de uma semana', 1, (s) => s.weeks),
  A('semana4', '💎', 'Mês perfeito', 'Complete as missões de 4 semanas seguidas', 4, (s) => s.weekStreak),
  A('semana12', '🌟', 'Sem folga', 'Complete as missões de 12 semanas', 12, (s) => s.weeks),
]
/** Conquistas que a pessoa vê (e que contam no total): sem as aposentadas que ela não ganhou. `all`: mostra todas. */
export const visibleAchievements = (has: (id: string) => boolean, all = false) => ACHIEVEMENTS.filter((a) => all || !a.retired || has(a.id))

/** Semana pedida: a salva, se for a mesma, ou uma zerada. */
export const weekState = (s: GoalState, now: number): WeekState => (s.week.id === weekOf(now) ? s.week : emptyWeek(weekOf(now)))
/** Semanas seguidas ainda valendo (perde quem deixou passar uma semana inteira). */
export const liveStreak = (s: GoalState, now: number) => (s.lastWeek === weekOf(now) || s.lastWeek === prevWeek(weekOf(now)) ? s.weekStreak : 0)

const add = (list: string[], x: string) => (x && !list.includes(x) ? [...list, x] : list)
const leaderId = (id: string) => id.replace(/_.*$/, '') // arte alternativa é o mesmo líder

export type GoalNews = { missions: string[]; achievements: string[]; weekDone: boolean }

/** Conta as partidas novas. Devolve o progresso atualizado (sem mexer no recebido) e o que foi cumprido agora. */
export function applyMatches(state: GoalState, matches: GoalMatch[]): { state: GoalState; news: GoalNews } {
  const s: GoalState = structuredClone(state)
  const news: GoalNews = { missions: [], achievements: [], weekDone: false }
  for (const m of [...matches].sort((a, b) => a.at - b.at)) {
    if (s.seen.includes(m.id)) continue
    s.seen.push(m.id)
    if (m.kind === 'robo' && m.turns < MIN_BOT_TURNS) continue
    const won = Number(m.won)
    const online = Number(m.kind === 'online')
    const hard = Number(m.kind === 'robo' && m.level === 'hard')
    const day = dayOf(m.at)
    const leader = leaderId(m.leader)
    s.games++
    s.wins += won
    s.online += online
    s.onlineWins += won * online
    s.hardWins += won * hard
    s.streak = m.won ? s.streak + 1 : 0
    s.best = Math.max(s.best, s.streak)
    if (day > s.lastDay) {
      s.days++
      s.lastDay = day
    }
    if (m.won) {
      s.leaders = add(s.leaders, leader)
      if (m.turns > 0 && m.turns <= 10) s.fastWin = true
      if (m.turns >= 25) s.longWin = true
    }

    const id = weekOf(m.at)
    // Partida atrasada (de outro aparelho, por exemplo) de uma semana que já passou não reabre a semana.
    if (id >= FIRST_WEEK && id >= s.week.id) {
      if (id !== s.week.id) s.week = emptyWeek(id)
      const w = s.week
      w.games++
      w.wins += won
      w.online += online
      w.onlineWins += won * online
      w.hard += hard
      w.turns += m.turns
      w.streak = m.won ? w.streak + 1 : 0
      w.best = Math.max(w.best, w.streak)
      w.days = add(w.days, day)
      w.leaders = add(w.leaders, leader)
      const list = missionsOf(id)
      for (const q of list)
        if (!w.done.includes(q.id) && q.value(w) >= q.goal) {
          w.done.push(q.id)
          news.missions.push(q.id)
        }
      if (s.lastWeek !== id && list.every((q) => w.done.includes(q.id))) {
        s.weekStreak = s.lastWeek === prevWeek(id) ? s.weekStreak + 1 : 1
        s.lastWeek = id
        s.weeks++
        news.weekDone = true
      }
    }
    for (const a of ACHIEVEMENTS)
      if (!s.got[a.id] && a.value(s) >= a.goal) {
        s.got[a.id] = m.at
        news.achievements.push(a.id)
      }
  }
  s.seen = s.seen.slice(-MAX_SEEN)
  return { state: s, news }
}
