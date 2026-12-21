# Ligar o "Entrar com Google"

O código já está pronto. O botão só aparece depois de cadastrar duas credenciais do Google no Worker.

## 1. Criar as credenciais no Google (uma vez)
1. Abra https://console.cloud.google.com/ e crie um projeto (ex.: "Playmat Live").
2. Menu **APIs e serviços → Tela de consentimento OAuth**: tipo **Externo**, nome do app "Playmat Live", seu e-mail de suporte. Página inicial: `https://mesa-tcg.favpetrocelli.workers.dev`; política de privacidade: a mesma com `/privacidade`; termos de serviço: a mesma com `/termos`. Escopos: `email`, `profile`, `openid`. Publique o app (status "Em produção") para qualquer pessoa conseguir entrar.
3. Menu **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**
   - URIs de redirecionamento autorizados: `https://mesa-tcg.favpetrocelli.workers.dev/api/oauth/google/callback`
     (se usar outro domínio no futuro, adicione também `https://<domínio>/api/oauth/google/callback`)
4. Copie o **ID do cliente** e a **Chave secreta do cliente**.

## 2. Guardar no Worker (Cloudflare)
Painel da Cloudflare → **Workers e Pages → mesa-tcg → Configurações → Variáveis e segredos → Adicionar**:
- `GOOGLE_CLIENT_ID` = ID do cliente (tipo **Segredo** também: variável de texto criada no painel pode sumir na próxima publicação)
- `GOOGLE_CLIENT_SECRET` = chave secreta (tipo **Segredo**)

Salve e faça o deploy. Pronto: o botão "Entrar com Google" aparece em "Entrar / criar conta".

## Como funciona
- Primeira vez: cria uma conta nova com nome tirado do e-mail (ex.: `felipe.p`, ou `felipe.p1234` se já existir) e liga ao Google.
- Próximas vezes: entra na mesma conta.
- Contas antigas de usuário e senha continuam iguais.

## Outras redes (depois)
Discord, Facebook e Apple seguem o mesmo formato: um `Provider` novo em `worker/services/oauth.ts` e duas variáveis `<REDE>_CLIENT_ID` / `<REDE>_CLIENT_SECRET`.
