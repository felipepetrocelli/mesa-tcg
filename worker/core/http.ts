/** Respostas HTTP padronizadas da API. */
export const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, x-cid',
}
export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors } })
export const fail = (msg: string, status = 400) => json({ error: msg }, status)
/** Corpo JSON do pedido; objeto vazio se vier inválido. */
export const body = async <T>(req: Request) => (await req.json().catch(() => ({}))) as Partial<T>
export const query = (req: Request, name: string) => new URL(req.url).searchParams.get(name)
export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') ?? 'x'
