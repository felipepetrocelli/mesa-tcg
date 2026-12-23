/**
 * Lê o código e devolve o texto que o jogador pode ver: tudo o que está direto no JSX e, no resto do código, o que parece português.
 * Trechos variáveis viram {}: `Faltam ${n} cartas` e <p>Faltam {n} cartas</p> dão "Faltam {} cartas".
 * Usado por scripts/i18n-check.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseSync } from 'vite'
import { split } from '../src/i18n/tr.ts'

export type Found = { text: string; at: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any

const ROOTS = ['src', 'shared', 'worker']
/** Só o dono do site vê estas telas; o próprio dicionário e o texto das cartas em português (que já tem o original em inglês) não contam. */
const SKIP = /(^|\/)(i18n|test)\/|features\/decks\/cardText\.ts$|data\/preset|data\/lessons\/|Admin(Reset|Database|Photos)\.tsx$|worker\/(db|durable|core)\/|worker\/routes\/database|backup\.ts$|\.d\.ts$/
/** Atributos e funções cujo texto não é para o jogador. */
const ATTRS = /^(className|class|style|type|id|key|name|href|src|d|viewBox|fill|stroke|rel|target|where|tag|sel|kind|role|autoComplete|inputMode|htmlFor|loading|draggable)$|^data-/
const CALLS = /querySelector|getItem|setItem|removeItem|addEventListener|removeEventListener|closest|matches|^hit$|^includes$|startsWith|endsWith|^has$|^get$|RegExp|dispatchEvent|matchMedia|warn|^log$|^error$/

const PT_CHARS = /[ãõçáéíóúâêôà]/i
const PT_WORDS =
  /\b(de|do|da|dos|das|em|no|na|nos|nas|um|uma|para|por|com|sem|que|se|seu|sua|seus|suas|meu|minha|os|as|ao|ou|mais|menos|quem|como|cartas?|jogador(es)?|jogar|jogo|jogue|partidas?|sala|turnos?|vez|vidas?|deck|decks|dano|ataques?|atacar|atacou|defesa|defender|mesa|topo|fundo|lixo|virar|ativar|descansar|comprar|comprou|jogou|usar|usou|pagar|pagou|trocar|abrir|fechar|salvar|entrar|sair|voltar|enviar|apagar|escolher|escolha|confirmar|cancelar|pular|passar|embaralhar|procurar|nenhum|nenhuma|todos|todas|todo|tudo|nome|senha|conta|amigos?|torneio|rodada|vencedor|venceu|perdeu|ganhou|empate|robô|regras?|ajuda|som|ligar|desligar|ligado|desligado|novo|nova|agora|hoje|ainda|outro|outra|este|esta|esse|essa|Personagens?|Palco|Evento|Eventos|custo|poder|efeitos?|dica|prévia|copiar|colar|adicionar|remover|tirar|colocar|anterior|carregando|Sim|Fichas?|Zerar|Manter|Aceitar|Recusar|Chamar|Assistir|Pausar|Continuar|Desfazer|Revelar|Ver|Mostrar|Limpar|Nunca|Sempre|Erro|Bloquear|Subir|Descer|Pronto|Feito|Valor|Data|Busca|Buscar|Cor|Cores|Tipo|Todas|Formato|Semana|Meta|Placar|Convidar|Revanche|Perdi|Painel|Mudo|Tabuleiro|Instalar|Oponente|Treinar|Ranking|Avisos|Escrever|Recebidas|Senhas|Ideia|Reabrir|Resolvido|Luz|Contador|Texto|Zonas|Tela|Girar|Enquadrar|Importar|Comece|Proibida|Rotacionou|Tenho|devolveu|nocauteado|insuficiente|ativos?|ativou|adicionou|Bloqueou|compartilhado|Compartilhar|Lista|Registro|Sortear|Repetir|deu|Minimizar|Principal|devolve|ganha|Sorte|Acertou|descansado|Conquistas|completas|Seguidas|Boa|Pensando|Ops|Pedido|Temporada|Geral|Torneios|Copiado|Selecionad[oa]s?|Total|Turno|Partida|Vazio|Vazia|Direita|Esquerda|Pontos|Perfil|Oculta|Visível|vida|carta|efeito|alvo|ativo|virou|virada|comprou|mandou|colocou|pediu|recusou|escolheu|escolhida|olhou|passou|desvirou|descansou|descansada|embaralhou|falta|faltam|leva|resiste|bloqueou|venceu|entrou|conectando|enviando|salvando|apagando|abrindo|medindo|assistindo|jogando|termina|semanas?|dias?|horas?|online agora|exceto|baixo|cima|dentro|fora|muito|pouco|já|depois|antes|motivo|denunciar|liga|desafio|publicar|baixar|imagem|vencer|jogada|solução|resposta|certo|errado|grupo|criar|criou|convite|privacidade|senha|termos)\b/i

/** O que vira chave do dicionário: sem emoji e pontuação nas pontas ("🏅 Ranking:" e "Ranking" são a mesma chave). */
export const core = (t: string) => split(t)[1]

export const looksPt = (t: string) => {
  const s = t.replace(/\{\}/g, ' ')
  return PT_CHARS.test(s) || (PT_WORDS.test(s) && !/^[a-z0-9_.:/\-#[\]=*"' ]+$/.test(s))
}

export function extract(root = path.resolve(import.meta.dirname, '..'), all = false): Found[] {
  const out = new Map<string, Found>()
  const files: string[] = []
  const walk = (d: string) => {
    for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
      const f = `${d}/${e.name}`
      if (e.isDirectory()) walk(f)
      else if (/\.tsx?$/.test(f) && !SKIP.test(f)) files.push(f)
    }
  }
  ROOTS.forEach(walk)

  for (const f of files.sort()) {
    const code = fs.readFileSync(path.join(root, f), 'utf8')
    const { program, errors } = parseSync(f, code)
    if (errors.length) throw new Error(`${f}: ${errors[0].message}`)
    const add = (raw: string, n: Node, ui = false) => {
      const text = raw.replace(/\s+/g, ' ').trim()
      if (!/\p{L}{2}/u.test(text.replace(/\{\}/g, '')) || (!all && !ui && !looksPt(text)) || out.has(text)) return
      out.set(text, { text, at: `${f}:${code.slice(0, n.start).split('\n').length}` })
    }
    /** Texto com {} no lugar do que varia, ou null se não há texto fixo. */
    const flat = (n: Node): string => {
      if (n.type === 'Literal' && typeof n.value === 'string') return n.value
      if (n.type === 'TemplateLiteral') return n.quasis.map((q: Node, i: number) => q.value.cooked + (i < n.expressions.length ? '{}' : '')).join('')
      if (n.type === 'BinaryExpression' && n.operator === '+') return flat(n.left) + flat(n.right)
      if (n.type === 'ParenthesizedExpression') return flat(n.expression)
      return '{}'
    }
    const visit = (n: Node): void => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) return n.forEach(visit)
      if (typeof n.type !== 'string') return
      if (/^(Import|ExportAll|TS(?!As|NonNull|Satisfies))/.test(n.type)) return
      if (n.type === 'JSXAttribute') {
        if (ATTRS.test(String(n.name.name))) return
        if (n.value?.type === 'Literal' && /^(title|placeholder|aria-label|alt|label)$/.test(String(n.name.name))) return add(n.value.value, n, true)
        return visit(n.value)
      }
      if (n.type === 'CallExpression' || n.type === 'NewExpression') {
        const c = n.callee
        const name = c.name ?? c.property?.name ?? ''
        if (CALLS.test(name)) {
          visit(c)
          return n.arguments.filter((a: Node) => a.type !== 'Literal' && a.type !== 'TemplateLiteral').forEach(visit)
        }
      }
      if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) return [n.left, n.right].filter((x) => x.type !== 'Literal').forEach(visit)
      if (n.type === 'SwitchCase') return visit(n.consequent)
      if (n.type === 'Property' && !n.computed) return visit(n.value)
      if (n.type === 'JSXElement' || n.type === 'JSXFragment') {
        visit(n.openingElement)
        // translate="no": o texto do próprio elemento aparece como está (ver jsx-runtime.ts).
        if (n.openingElement?.attributes.some((x: Node) => x.name?.name === 'translate' && x.value?.value === 'no')) return n.children.filter((c: Node) => c.type === 'JSXElement').forEach(visit)
        // Texto e valores vizinhos formam uma frase só; um elemento no meio separa.
        let run = ''
        const end = () => {
          add(run, n, true)
          run = ''
        }
        for (const c of n.children) {
          if (c.type === 'JSXText') run += jsxText(c.value)
          else if (c.type === 'JSXExpressionContainer') {
            const e = c.expression
            if (e.type === 'JSXEmptyExpression') continue
            if (hasJsx(e)) end()
            else run += flat(e)
            visit(e)
          } else {
            end()
            visit(c)
          }
        }
        return end()
      }
      if (n.type === 'Literal') return typeof n.value === 'string' ? add(n.value, n) : undefined
      if (n.type === 'TemplateLiteral' || (n.type === 'BinaryExpression' && n.operator === '+')) {
        const t = flat(n)
        if (t.replace(/\{\}/g, '').trim()) add(t, n)
        return n.type === 'TemplateLiteral' ? visit(n.expressions) : [n.left, n.right].filter((x) => !/^(Literal|TemplateLiteral)$/.test(x.type) && !(x.type === 'BinaryExpression' && x.operator === '+')).forEach(visit)
      }
      for (const k of Object.keys(n)) if (k !== 'type' && k !== 'start' && k !== 'end') visit(n[k])
    }
    visit(program.body)
  }
  return [...out.values()]
}

const hasJsx = (n: Node): boolean => {
  if (!n || typeof n !== 'object') return false
  if (Array.isArray(n)) return n.some(hasJsx)
  if (n.type === 'JSXElement' || n.type === 'JSXFragment') return true
  return Object.keys(n).some((k) => typeof n[k] === 'object' && hasJsx(n[k]))
}

/** Mesma regra do React: quebra de linha com espaços em volta some; o resto fica. */
function jsxText(t: string) {
  const lines = t.split(/\r?\n/)
  return lines
    .map((l, i) => (i > 0 ? l.replace(/^[ \t]+/, '') : l))
    .map((l, i) => (i < lines.length - 1 ? l.replace(/[ \t]+$/, '') : l))
    .filter(Boolean)
    .join(' ')
}
