import { body, fail, json } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { fromMainWorkflow } from '../services/github.ts'
import { sendPush } from '../services/push.ts'

/** Uma versão não entrou no ar: quem avisa é o GitHub (.github/workflows/publicacao.yml), e o recado vai para o aparelho dos admins. */
export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'POST',
    path: '/api/deploy/alert',
    handler: async ({ req, env, origin }) => {
      const token = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
      if (!(await fromMainWorkflow(token))) return fail('Só o GitHub do projeto pode avisar.', 403)
      const b = await body<{ title: string; failed: boolean }>(req)
      const title = String(b.title ?? '').slice(0, 100)
      const why = b.failed === true ? 'A Cloudflare deu erro ao publicar.' : 'A Cloudflare ainda não publicou, e já passou do tempo normal.'
      const admins = (env.ADMINS ?? '').split(',').map((x) => `user:${x.trim().toLowerCase()}`)
      const sent = await sendPush(env.DB, admins, { title: 'Uma versão não entrou no ar', body: `${title}. ${why} O site continua na versão anterior.`, url: '/', tag: 'deploy' }, origin)
      return json({ sent })
    },
  },
]
