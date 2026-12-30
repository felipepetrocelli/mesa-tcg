/** Anotações por confronto: o que funcionou contra cada Líder. Usado pelo site e pelo servidor. Sem tela e sem banco. */

/** `mine` vazio: vale com qualquer Líder meu. `rev`: versão na conta (0 = ainda não está lá). */
export type Note = { foe: string; mine: string; text: string; rev: number }
/** Anotação deste navegador. `dirty`: mudou aqui e a conta ainda não sabe. Texto vazio e `dirty`: apagada aqui. `at`: quando mudou. */
export type LocalNote = Note & { at: number; dirty?: boolean }

/** O que dá para digitar numa anotação. */
export const NOTE_MAX = 2000
/** O que a conta guarda: juntar duas versões do mesmo texto pode passar do limite de digitar. */
export const NOTE_STORE = 4000
/** Anotações por conta e por pedido. */
export const NOTES_MAX = 500
export const NOTES_BATCH = 50

/** Arte alternativa é o mesmo Líder. */
export const baseId = (id: string) => id.split('_')[0]
export const noteKey = (n: { foe: string; mine: string }) => `${n.foe}|${n.mine}`
/** O texto como fica na conta: sem espaço sobrando nas pontas, no tamanho e sem meio emoji no corte. */
export const cleanNote = (s: string) => s.replaceAll('\0', '').slice(0, NOTE_STORE).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').trim()

/** Anotações com texto contra um Líder: a deste Líder meu primeiro, depois a geral e as dos outros. */
export function notesFor<T extends Note>(notes: T[], foe: string, mine = ''): T[] {
  const [f, m] = [baseId(foe), baseId(mine)]
  const rank = (n: Note) => (m && n.mine === m ? 0 : n.mine ? 2 : 1)
  return notes.filter((n) => n.foe === f && n.text.trim()).sort((a, b) => rank(a) - rank(b))
}

/**
 * Junta o que está neste navegador com o que veio da conta. `sent`: o que este navegador acabou de mandar.
 * Ninguém perde texto: se a mesma anotação mudou aqui e em outro aparelho, ficam os dois textos, um embaixo do outro.
 */
export function mergeNotes(local: LocalNote[], cloud: Note[], sent: Note[] = []): LocalNote[] {
  const [here, there, mail] = [local, cloud, sent].map((l: Note[]) => new Map(l.map((n) => [noteKey(n), n]))) as [Map<string, LocalNote>, Map<string, Note>, Map<string, Note>]
  const out: LocalNote[] = []
  for (const k of new Set([...here.keys(), ...there.keys()])) {
    const [l, c, s] = [here.get(k), there.get(k), mail.get(k)]
    // Sem mudança daqui: vale a conta (texto igual fica como está, para não mexer no que a pessoa digita).
    if (!l?.dirty) {
      if (c) out.push({ ...c, text: l && cleanNote(l.text) === c.text ? l.text : c.text, at: c.rev })
      continue
    }
    const mine = cleanNote(l.text)
    const [theirs, rev] = [c?.text ?? '', c?.rev ?? 0]
    if (mine === theirs) {
      if (c) out.push({ ...l, rev, at: rev, dirty: undefined })
      continue
    }
    // A conta está como eu deixei (ninguém mais mexeu): vale o que está aqui.
    if (rev === l.rev || (s && theirs === s.text)) out.push({ ...l, rev })
    // Apagada de um lado e mudada do outro: fica o texto.
    else if (!mine) out.push({ ...c!, at: rev })
    else if (!theirs || mine.includes(theirs)) out.push({ ...l, rev })
    else if (theirs.includes(mine)) out.push({ ...c!, at: rev })
    else out.push({ ...l, text: `${theirs}\n\n${mine}`, rev })
  }
  return out
}
