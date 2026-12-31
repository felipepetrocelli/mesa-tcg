/**
 * Imagem de vitória ou conquista para postar nos stories (1080 × 1920), desenhada no próprio navegador.
 * O nome e a mesa do oponente nunca entram: a imagem é pública e ele não pediu para aparecer.
 */
import type { Achievement, BotLevel } from '../../../shared/goals'
import { LOCALE, pick, tr } from '../../i18n'
import { SAMPLE, hasSample } from '../../shared/officialArt'
import { APP_NAME, SITE_URL } from '../../shared/brand'
import { fallbackImgs, type Card } from '../decks/cards'
import type { Match } from '../game/history'
import { finalLabel, matchGame } from '../game/counters'
import type { GameId } from '../../../shared/games'
import { GAMES } from '../../games'

type Leader = { id: string; name?: string; color?: string }
export type Story =
  | { kind: 'win'; at: number; title: string; text: string; detail: string; me?: Leader; opp?: Leader; /** Partida por câmera: onde estão as fotos dela. */ shots?: string; life?: [number, number]; score?: [number, number]; /** Sem isto, One Piece. */ game?: GameId }
  | { kind: 'medal'; at: number; title: string; text: string; detail: string; icon: string }

const gameOfStory = (s: Story) => (s.kind === 'win' && s.game && GAMES[s.game]) || GAMES.onepiece

const BOT: Record<BotLevel, string> = { easy: 'o robô fácil', normal: 'o robô normal', hard: 'o robô difícil' }
const playerName = () => localStorage.getItem('mesa.name')?.trim() ?? ''

/** Vitória do jogador (online ou contra o robô). Derrota, Prática solo e robô × robô não têm imagem. */
export function winStory(m: Match, byId: Map<string, Card>): Story | null {
  if (m.result !== 'win' || m.kind === 'solo' || m.watched) return null
  const leader = (id?: string): Leader | undefined => id ? { id, name: byId.get(id)?.name, color: byId.get(id)?.colors[0] } : undefined
  const me = leader(m.me.leader)
  const opp = leader(m.opp.leader)
  const name = m.kind === 'online' ? m.me.name.trim() : playerName()
  const mine = name && me?.name ? pick(`${name} de ${me.name}`, `${name} with ${me.name}`) : (me?.name ?? name)
  const rival = opp?.name ? pick(`contra ${opp.name}`, `vs. ${opp.name}`) : ''
  const game = matchGame(m)
  const beat = m.kind === 'online' ? (game.id === 'onepiece' ? 'uma partida online' : `uma partida online de ${game.short}`) : m.level ? BOT[m.level] : 'o robô'
  return {
    kind: 'win',
    at: m.upd,
    title: 'Vitória!',
    text: `Venci ${beat} em ${m.turns} turno${m.turns === 1 ? '' : 's'}`,
    detail: [mine, rival].filter(Boolean).join(' '),
    me,
    opp,
    ...(m.cam && { shots: m.id }),
    life: m.end?.life,
    score: m.end?.score,
    ...(game.id !== 'onepiece' && { game: game.id }),
  }
}

export function medalStory(a: Achievement, at: number): Story {
  const name = playerName()
  return { kind: 'medal', at, title: a.name, icon: a.icon, text: a.text, detail: name ? `Conquista de ${name}` : 'Conquista desbloqueada' }
}

// ---- Desenho ----
const W = 1080
const H = 1920
const M = 64
/** Faixa do meio, cortada na diagonal: o meu lado e o do oponente. */
const BAND = { y: 590, h: 800 }
const NAVY = '#0f1b33'
const GOLD = '#f2b134'
const RED = '#e0483e'
const TEXT = '#f4f6fb'
const MUTED = '#a9b4cc'
const BODY = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
/** Cor do líder no tapete, escura o bastante para a carta se destacar. */
const MAT: Record<string, string> = { Red: '#8f2323', Green: '#1b6b4c', Blue: '#1f5a94', Purple: '#5d3486', Black: '#3b4152', Yellow: '#96741a',
  // Tipos de Pokémon.
  Grass: '#2f6b2a', Fire: '#93341a', Water: '#1f5a94', Lightning: '#8a6c10', Psychic: '#6a3486', Fighting: '#7d4320', Darkness: '#2a3346', Metal: '#525e6b', Dragon: '#6e5f1c', Fairy: '#8f3f68', Colorless: '#59616b' }
const CARD_RATIO = 838 / 600
const IMG_TIMEOUT = 8000

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image()
    const t = setTimeout(() => done(null), IMG_TIMEOUT)
    const end = (r: HTMLImageElement | null) => (clearTimeout(t), done(r))
    // Sem CORS o navegador não deixa exportar a imagem.
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => end(img)
    img.onerror = () => end(null)
    img.src = src
  })
}
/** A foto com a marca SAMPLE por cima. Sem a marca, a foto não entra. */
async function withSample(img: HTMLImageElement) {
  const mark = await loadImg(SAMPLE)
  if (!mark) return null
  const cv = document.createElement('canvas')
  cv.width = img.naturalWidth
  cv.height = img.naturalHeight
  const c = cv.getContext('2d')!
  c.drawImage(img, 0, 0)
  c.drawImage(mark, 0, 0, cv.width, cv.height)
  return cv
}
async function cardImg(l?: Leader) {
  if (!l) return null
  for (const u of fallbackImgs(l.id)) {
    const img = await loadImg(u)
    if (img) return hasSample(l.id) ? withSample(img) : img
  }
  return null
}

/** Escreve em uma linha, diminuindo a letra até caber. */
function line(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, size: number, font: (px: number) => string) {
  let px = size
  do c.font = font(px)
  while (c.measureText(text).width > max && (px -= 2) > 24)
  c.fillText(text, x, y, max)
}

function drawCard(c: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement | null, l: Leader, cx: number, cy: number, w: number, deg: number, beaten: boolean) {
  const h = w * CARD_RATIO
  const r = w * 0.045
  c.save()
  c.translate(cx, cy)
  c.rotate((deg * Math.PI) / 180)
  c.beginPath()
  c.roundRect(-w / 2, -h / 2, w, h, r)
  c.shadowColor = 'rgba(0,0,0,.6)'
  c.shadowBlur = 50
  c.shadowOffsetY = 20
  c.fillStyle = '#141b2e'
  c.fill()
  c.shadowColor = 'transparent'
  c.save()
  c.clip()
  if (img) c.drawImage(img, -w / 2, -h / 2, w, h)
  else {
    // Sem a imagem oficial: a carta vai com a cor e o nome do líder.
    c.fillStyle = MAT[l.color ?? ''] ?? '#141b2e'
    c.fillRect(-w / 2, -h / 2, w, h)
    c.fillStyle = TEXT
    c.textAlign = 'center'
    line(c, l.name ?? l.id, 0, 0, w - 60, 64, (px) => `${px}px Bangers`)
  }
  if (beaten) {
    c.fillStyle = 'rgba(11,18,34,.55)'
    c.fillRect(-w / 2, -h / 2, w, h)
  }
  c.restore()
  c.lineWidth = beaten ? 4 : 10
  c.strokeStyle = beaten ? 'rgba(244,246,251,.35)' : GOLD
  c.stroke()
  c.restore()
}

function drawMedal(c: CanvasRenderingContext2D, icon: string, cx: number, cy: number) {
  const R = 280
  const ring = c.createLinearGradient(0, cy - R, 0, cy + R)
  ring.addColorStop(0, '#f7d27a')
  ring.addColorStop(1, '#c9831a')
  c.save()
  c.shadowColor = 'rgba(0,0,0,.6)'
  c.shadowBlur = 60
  c.shadowOffsetY = 24
  c.fillStyle = ring
  c.beginPath()
  c.arc(cx, cy, R, 0, Math.PI * 2)
  c.fill()
  c.restore()
  c.fillStyle = NAVY
  c.beginPath()
  c.arc(cx, cy, R - 34, 0, Math.PI * 2)
  c.fill()
  c.font = `270px ${BODY}`
  c.fillStyle = TEXT
  c.textAlign = 'center'
  // Cada aparelho desenha o emoji com uma altura: centraliza pela medida real.
  const m = c.measureText(icon)
  c.fillText(icon, cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
}

/** Logo, igual a public/icon.svg (sem o fundo). */
function drawLogo(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  c.save()
  c.translate(x, y)
  c.scale(size / 64, size / 64)
  const box = (bx: number, by: number, w: number, h: number, r: number, fill: string, stroke: string, lw: number) => {
    c.beginPath()
    c.roundRect(bx, by, w, h, r)
    c.fillStyle = fill
    c.fill()
    c.strokeStyle = stroke
    c.lineWidth = lw
    c.stroke()
  }
  const tilted = (deg: number, draw: () => void) => {
    c.save()
    c.translate(32, 34)
    c.rotate((deg * Math.PI) / 180)
    c.translate(-32, -34)
    draw()
    c.restore()
  }
  box(5, 9, 54, 46, 10, '#1d3a6e', GOLD, 2.5)
  tilted(-14, () => box(17, 17, 17, 24, 2.5, RED, '#fff', 1.6))
  tilted(10, () => box(29, 16, 17, 24, 2.5, GOLD, '#fff', 1.6))
  c.beginPath()
  c.arc(54, 11, 7, 0, Math.PI * 2)
  c.fillStyle = RED
  c.fill()
  c.strokeStyle = NAVY
  c.lineWidth = 3
  c.stroke()
  c.beginPath()
  c.arc(54, 11, 2.6, 0, Math.PI * 2)
  c.fillStyle = '#fff'
  c.fill()
  c.restore()
}

async function photoImg(b?: Blob) {
  if (!b) return null
  const url = URL.createObjectURL(b)
  try {
    return await loadImg(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Foto da mesa em destaque; embaixo, os dois Líderes e o placar entre eles. */
function drawTable(c: CanvasRenderingContext2D, s: Extract<Story, { kind: 'win' }>, photo: HTMLImageElement, mine: HTMLImageElement | HTMLCanvasElement | null, theirs: HTMLImageElement | HTMLCanvasElement | null) {
  const box = { x: 40, y: 566, w: W - 80, h: 562 }
  const put = (scale: number) => {
    const [w, h] = [photo.naturalWidth * scale, photo.naturalHeight * scale]
    c.drawImage(photo, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h)
  }
  const [sx, sy] = [box.w / photo.naturalWidth, box.h / photo.naturalHeight]
  c.save()
  c.beginPath()
  c.roundRect(box.x, box.y, box.w, box.h, 28)
  c.save()
  c.clip()
  // Câmera em pé ou quadrada: a foto vai inteira, com ela mesma escurecida nos lados.
  put(Math.max(sx, sy))
  c.fillStyle = 'rgba(11,18,34,.72)'
  c.fillRect(box.x, box.y, box.w, box.h)
  put(Math.min(sx, sy))
  c.restore()
  c.lineWidth = 8
  c.strokeStyle = GOLD
  c.stroke()
  c.restore()

  if (s.me) drawCard(c, mine, s.me, 196, 1226, 244, -5, false)
  if (s.opp) drawCard(c, theirs, s.opp, W - 196, 1226, 244, 5, true)
  c.textAlign = 'center'
  if (!s.life) return
  const mid = 400
  c.fillStyle = MUTED
  line(c, tr(finalLabel(gameOfStory(s))), W / 2, 1204, mid, 36, (px) => `500 ${px}px ${BODY}`)
  c.fillStyle = TEXT
  line(c, `${s.life[0]} × ${s.life[1]}`, W / 2, 1330, mid, 140, (px) => `${px}px Bangers`)
  if (s.score) {
    c.fillStyle = GOLD
    line(c, tr(`Melhor de 3: ${s.score[0]} × ${s.score[1]}`), W / 2, 1390, mid, 36, (px) => `700 ${px}px ${BODY}`)
  }
}

/** Sem foto: tapete dividido na diagonal, com os Líderes grandes (ou a medalha). */
function drawMat(c: CanvasRenderingContext2D, s: Story, mine: HTMLImageElement | HTMLCanvasElement | null, theirs: HTMLImageElement | HTMLCanvasElement | null) {
  const { y, h } = BAND
  const [top, bottom] = [690, 390]
  c.fillStyle = (s.kind === 'win' && MAT[s.me?.color ?? '']) || '#1f3f78'
  c.fillRect(0, y, W, h)
  c.beginPath()
  c.moveTo(top, y)
  c.lineTo(W, y)
  c.lineTo(W, y + h)
  c.lineTo(bottom, y + h)
  c.closePath()
  c.fillStyle = (s.kind === 'win' && MAT[s.opp?.color ?? '']) || '#182f5a'
  c.fill()
  c.fillStyle = 'rgba(11,18,34,.5)'
  c.fill()
  c.save()
  c.beginPath()
  c.rect(0, y, W, h)
  c.clip()
  c.beginPath()
  c.moveTo(top + 15, y - 40)
  c.lineTo(bottom - 15, y + h + 40)
  c.strokeStyle = GOLD
  c.lineWidth = 12
  c.stroke()
  c.restore()

  const cy = y + h / 2
  if (s.kind === 'medal') drawMedal(c, s.icon, W / 2, cy)
  else {
    if (s.opp) drawCard(c, theirs, s.opp, s.me ? 830 : W / 2, s.me ? cy - 20 : cy, s.me ? 380 : 500, 9, true)
    if (s.me) drawCard(c, mine, s.me, s.opp ? 370 : W / 2, cy, 520, -5, false)
    if (!s.me && !s.opp) drawMedal(c, '🏆', W / 2, cy)
  }
}

/** `shot`: foto da minha mesa (partida por câmera). */
export async function drawStory(s: Story, shot?: Blob): Promise<Blob> {
  const [photo, mine, theirs] = await Promise.all([photoImg(shot), cardImg(s.kind === 'win' ? s.me : undefined), cardImg(s.kind === 'win' ? s.opp : undefined), document.fonts.load('100px Bangers').catch(() => [])])
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const c = cv.getContext('2d')
  if (!c) throw new Error('Este navegador não consegue criar a imagem.')

  const bg = c.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, NAVY)
  bg.addColorStop(0.35, '#13264a')
  bg.addColorStop(1, '#0b1222')
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)

  // Cabeçalho, abaixo da área que o Instagram cobre com o nome do perfil.
  drawLogo(c, M, 196, 92)
  c.textAlign = 'left'
  c.font = '60px Bangers'
  c.fillStyle = TEXT
  const [first, ...rest] = APP_NAME.toUpperCase().split(' ')
  c.fillText(first, 178, 264)
  const firstW = c.measureText(`${first} `).width
  c.fillStyle = GOLD
  c.fillText(rest.join(' '), 178 + firstW, 264)
  c.textAlign = 'right'
  c.font = `500 34px ${BODY}`
  c.fillStyle = MUTED
  c.fillText(new Date(s.at).toLocaleDateString(LOCALE), W - M, 258)

  c.textAlign = 'center'
  c.fillStyle = GOLD
  line(c, tr(s.title).toUpperCase(), W / 2, 515, W - 2 * M, 215, (px) => `${px}px Bangers`)

  if (s.kind === 'win' && photo) drawTable(c, s, photo, mine, theirs)
  else drawMat(c, s, mine, theirs)

  c.textAlign = 'center'
  c.fillStyle = TEXT
  line(c, tr(s.text), W / 2, 1472, W - 2 * M, 54, (px) => `700 ${px}px ${BODY}`)
  c.fillStyle = MUTED
  line(c, tr(s.detail), W / 2, 1532, W - 2 * M, 38, (px) => `500 ${px}px ${BODY}`)

  c.beginPath()
  c.roundRect(M, 1578, W - 2 * M, 92, 20)
  c.fillStyle = RED
  c.fill()
  c.fillStyle = '#fff'
  c.font = `700 44px ${BODY}`
  c.fillText(SITE_URL.replace('https://', ''), W / 2, 1639)
  c.font = `500 26px ${BODY}`
  c.fillStyle = MUTED
  const def = gameOfStory(s)
  line(c, tr(def.legal ?? `Projeto de fãs, sem ligação com ${def.id === 'onepiece' ? 'a Bandai' : def.owner}`), W / 2, 1714, W - 2 * M, 26, (px) => `500 ${px}px ${BODY}`)

  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('Não consegui criar a imagem.'))), 'image/jpeg', 0.92))
}
