/**
 * Espera a Cloudflare pôr no ar o commit deste push e avisa os admins se ela não puser.
 * Roda no GitHub (.github/workflows/publicacao.yml), que passa SHA, TITLE, REPO e GITHUB_TOKEN.
 */
const { SHA, TITLE = '', REPO, GITHUB_TOKEN, ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN } = process.env
const SITE = process.env.SITE ?? 'https://mesa-tcg.favpetrocelli.workers.dev'
const API = process.env.API ?? 'https://api.github.com'
const EVERY = Number(process.env.EVERY_MS ?? 30_000)
const LIMIT = Number(process.env.LIMIT_MS ?? 40 * 60_000)
/** A prévia de um branch parado neste mesmo commit aparece com o mesmo nome: espera a publicação de verdade antes de dizer que deu erro. */
const GRACE = Number(process.env.GRACE_MS ?? 10 * 60_000)

const getJson = async (url, headers = {}) => {
  // Falha de rede não é falha de publicação: tenta de novo na próxima volta.
  const r = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) }).catch(() => null)
  return r?.ok ? r.json().catch(() => null) : null
}
const isLive = async () => (await getJson(`${SITE}/version.json?t=${Date.now()}`))?.commit === SHA

/** Última compilação da Cloudflare para este commit (some da lista enquanto está na fila). */
async function build() {
  const d = await getJson(`${API}/repos/${REPO}/commits/${SHA}/check-runs?per_page=100`, { authorization: `Bearer ${GITHUB_TOKEN}`, accept: 'application/vnd.github+json' })
  return d?.check_runs?.filter((c) => c.app?.slug === 'cloudflare-workers-and-pages').sort((a, b) => b.id - a.id)[0]
}

async function alert(failed) {
  const id = await getJson(`${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=playmat-live`, { authorization: `Bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}` })
  const r = await fetch(`${SITE}/api/deploy/alert`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${id?.value}` },
    body: JSON.stringify({ title: TITLE.split('\n')[0], failed }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  console.log(r?.ok ? `Aviso enviado para ${(await r.json()).sent} aparelho(s).` : `O aviso no aparelho não saiu (${r?.status ?? 'sem resposta'}). Fica o e-mail do GitHub.`)
}

const end = Date.now() + LIMIT
let failed = false
let failedAt = 0
for (;;) {
  if (await isLive()) {
    console.log(`No ar: ${SHA}`)
    process.exit(0)
  }
  const b = await build()
  failed = b?.status === 'completed' && !['success', 'skipped', 'neutral'].includes(b.conclusion)
  failedAt = failed ? failedAt || Date.now() : 0
  if ((failed && Date.now() - failedAt >= GRACE) || Date.now() > end) {
    console.log(`::error::Esta versão não entrou no ar: ${failed ? 'a Cloudflare deu erro' : 'passou do tempo'}. ${b?.details_url ?? ''}`)
    break
  }
  await new Promise((r) => setTimeout(r, EVERY))
}
await alert(failed)
process.exit(1)
