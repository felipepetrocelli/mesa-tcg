#!/usr/bin/env node
/**
 * Organiza src/ por área (a pasta shared/ da raiz, usada também pelo worker, não é mexida): move os arquivos (git mv) e corrige todos os imports.
 * Pode rodar de novo quantas vezes precisar (ex.: depois de juntar uma branch antiga):
 * só move o que ainda está no lugar antigo e só reescreve imports que apontam para lugares antigos.
 *
 *   node scripts/reorg-src.mjs          aplica
 *   node scripts/reorg-src.mjs --check  só diz se falta algo (sai com 1 se faltar)
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const check = process.argv.includes('--check')

/** Área → arquivos (nome sem pasta). Arquivos de src/lib e src/components. */
const AREAS = {
  'app': ['lazy.tsx', 'Lobby.tsx', 'Tutorial.tsx'],
  'features/game': [
    'rules.ts', 'effects.ts', 'effectText.ts', 'effectRun.ts', 'cardFilter.ts', 'conditions.ts', 'targets.ts', 'contFx.ts', 'replace.ts', 'reactions.ts', 'virtual.ts', 'history.ts', 'bot.ts', 'formats.ts', 'savedGame.ts', 'handCounter.ts', 'counterEvent.ts', 'fieldRules.ts', 'sim.ts', 'botThink.ts', 'botSearch.ts', 'bot.worker.ts', 'guided.ts', 'GuidedCoach.tsx', 'guided.css',
    'VirtualPlay.tsx', 'BattlePanel.tsx', 'EffectQueue.tsx', 'ChoicePrompt.tsx', 'CardChoice.tsx', 'ReplacePrompt.tsx', 'HandTrashPrompt.tsx', 'Counters.tsx', 'AttackArrow.tsx', 'DragArrow.tsx', 'DiceRoll.tsx', 'ChessClock.tsx', 'SoloPractice.tsx', 'HistoryView.tsx', 'FxLayer.tsx', 'RulesView.tsx',
  ],
  'features/camera': ['vision.ts', 'edgeDetect.ts', 'recog.worker.ts', 'useRecognition.ts', 'cardIndex.ts', 'zones.ts', 'media.ts', 'VideoView.tsx', 'CameraWizard.tsx', 'IdentifyDialog.tsx', 'TokenBox.tsx', 'VirtualBoard.tsx'],
  'features/online': ['room.ts', 'roomMessages.ts', 'matchmaking.ts', 'version.ts', 'SpectatorView.tsx', 'FriendsPanel.tsx', 'Emotes.tsx', 'GameDialogs.tsx'],
  'features/account': ['account.ts', 'bgNotify.ts', 'pwa.ts', 'usage.ts', 'AccountBox.tsx', 'AdminReset.tsx', 'AdminDatabase.tsx', 'RecoveryCode.tsx', 'Feedback.tsx', 'DeleteAccount.tsx'],
  'features/profile': ['stats.ts', 'RankingView.tsx', 'PendingResults.tsx', 'StatsView.tsx'],
  'features/decks': ['decks.ts', 'deckCode.ts', 'cards.ts', 'qr.ts', 'DeckBuilder.tsx', 'DeckOptions.tsx', 'DeckFriends.tsx', 'collection.ts', 'useCollection.ts', 'CollectionView.tsx', 'MissingCards.tsx'],
  'features/tourney': ['tourney.ts', 'tourneyStore.ts', 'TourneyView.tsx'],
  'features/league': ['LeagueView.tsx', 'league.css'],
  'features/goals': ['goals.ts', 'Goals.tsx', 'GoalsView.tsx', 'goals.css'],
  'shared': ['types.ts', 'brand.ts', 'fx.ts', 'sfx.ts', 'mouseDrag.ts', 'touch.ts', 'CardImg.tsx', 'CardPanel.tsx', 'HoverPreview.tsx', 'LogText.tsx', 'Logo.tsx', 'MobileNav.tsx', 'Movable.tsx', 'CopyButton.tsx', 'Fold.tsx', 'LegalLinks.tsx', 'wakeLock.ts'],
}
const OLD_DIRS = ['src/lib', 'src/components']
const SCAN = ['src', 'tests', 'scripts', 'e2e']
const EXT = ['.ts', '.tsx', '.mjs', '.js']

// Mapa caminho antigo → novo (relativos à raiz).
const moves = new Map()
for (const [area, files] of Object.entries(AREAS)) for (const f of files) for (const d of OLD_DIRS) moves.set(`${d}/${f}`, `src/${area}/${f}`)
const where = new Map() // novo destino de qualquer caminho (antigo ou novo)
for (const [o, n] of moves) {
  where.set(o, n)
  where.set(n, n)
}

const walk = (d) =>
  !fs.existsSync(path.join(ROOT, d))
    ? []
    : fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => {
        const p = `${d}/${e.name}`
        if (e.isDirectory()) return e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(p)
        return EXT.includes(path.extname(e.name)) ? [p] : []
      })

// Arquivos que ainda faltam mover (e os que estão em src/lib ou src/components sem área definida).
const pending = [...moves].filter(([o]) => fs.existsSync(path.join(ROOT, o)))
const unmapped = OLD_DIRS.flatMap(walk).filter((f) => !moves.has(f))

/** Resolve um import relativo, a partir da pasta onde o arquivo estava, para um caminho de arquivo da raiz. */
function resolve(fromDir, spec) {
  const [bare] = spec.split('?')
  const base = path.posix.normalize(path.posix.join(fromDir, bare))
  const cands = [base, ...EXT.map((e) => base + e), ...EXT.map((e) => `${base}/index${e}`)]
  for (const c of cands) if (where.has(c) || fs.existsSync(path.join(ROOT, c))) return c
  return null
}
const IMPORT_RE = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\2/g

/** Pasta antiga de um arquivo que já está no lugar novo (para imports escritos do jeito antigo). */
const oldOf = new Map([...moves].map(([o, n]) => [n, o]))

/** Arquivo novo de uma branch antiga que o git já levou para a pasta nova: a pasta antiga era src/lib (.ts) ou src/components (.tsx). */
const guessOld = (file) => (/^src\/(features|app|shared)\//.test(file) ? `${file.endsWith('.tsx') ? 'src/components' : 'src/lib'}/${path.posix.basename(file)}` : file)
/** Último recurso: um arquivo de src/ com o mesmo nome (os nomes são únicos). */
let byName
function findByName(spec) {
  byName ??= Map.groupBy(walk('src'), (f) => path.posix.basename(f).replace(/\.(tsx?|mjs|js)$/, ''))
  const hit = byName.get(path.posix.basename(spec.split('?')[0]).replace(/\.(tsx?|mjs|js)$/, ''))
  return hit?.length === 1 ? hit[0] : null
}

/** movedNow: o arquivo acabou de ser movido, então todos os imports dele ainda são do lugar antigo. */
function rewrite(file, movedNow) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8')
  const fromNew = path.posix.dirname(file)
  const fromOld = path.posix.dirname(movedNow ?? oldOf.get(file) ?? guessOld(file))
  const first = movedNow ? fromOld : fromNew
  const second = movedNow ? fromNew : fromOld
  let changed = false
  const out = src.replace(IMPORT_RE, (all, pre, q, spec) => {
    let target = resolve(first, spec) ?? resolve(second, spec)
    // Import do jeito antigo que não existe mais (ex.: '../lib/sim' de um arquivo novo): procura pelo nome.
    if (!target && /\/(lib|components)\//.test(spec)) target = findByName(spec)
    if (!target) return all
    const dest = where.get(target) ?? target
    const [bare, query] = spec.split('?')
    // Mantém o estilo do import: com ou sem extensão.
    const ext = path.posix.extname(bare)
    let rel = path.posix.relative(fromNew, ext ? dest : dest.replace(/\.(tsx?|mjs|js)$/, ''))
    if (!rel.startsWith('.')) rel = './' + rel
    const next = rel + (query ? `?${query}` : '')
    if (next === spec) return all
    changed = true
    return `${pre}${q}${next}${q}`
  })
  if (changed && !check) fs.writeFileSync(path.join(ROOT, file), out)
  return changed
}

if (check) {
  const stale = SCAN.flatMap(walk).filter((f) => rewrite(f, null))
  const bad = [...pending.map(([o]) => `mover ${o}`), ...unmapped.map((f) => `sem área: ${f}`), ...stale.map((f) => `imports antigos: ${f}`)]
  if (bad.length) {
    console.log(bad.join('\n'))
    process.exit(1)
  }
  console.log('src/ organizado.')
  process.exit(0)
}

if (unmapped.length) {
  console.error(`Arquivos sem área definida (adicione em AREAS):\n${unmapped.join('\n')}`)
  process.exit(1)
}
for (const [o, n] of pending) {
  fs.mkdirSync(path.join(ROOT, path.dirname(n)), { recursive: true })
  execFileSync('git', ['mv', o, n], { cwd: ROOT })
}
const movedFrom = new Map(pending.map(([o, n]) => [n, o]))
let n = 0
for (const f of SCAN.flatMap(walk)) if (rewrite(f, movedFrom.get(f) ?? null)) n++
for (const d of OLD_DIRS) if (fs.existsSync(path.join(ROOT, d)) && !fs.readdirSync(path.join(ROOT, d)).length) fs.rmdirSync(path.join(ROOT, d))
console.log(`${pending.length} arquivos movidos, imports corrigidos em ${n} arquivos.`)
