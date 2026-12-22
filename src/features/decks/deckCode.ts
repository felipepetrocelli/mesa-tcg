/**
 * Código de deck compacto ("2…"), compatível com o código de deck do OPlayTCG,
 * para importar e exportar decks entre os dois sites.
 *
 * Formato: "2" + bits em base64url + 1 caractere de verificação.
 * Bits: tem líder (1) [+ líder], quantidade de entradas (7), entradas ordenadas pelo código.
 * Cada carta: mesmo set da anterior (1, só nas entradas) | família (4) [+ letras] + set (7),
 * número (10), cópias−1 (2). Códigos fora do padrão vão como texto (família 15).
 */
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const FAMILIES = ['OP', 'ST', 'EB', 'PRB', 'P']

type Parts = { prefix: string; set: number; num: number }
export type CodeDeck = { leader: string | null; entries: { code: string; qty: number }[] }

function check(s: string) {
  let t = 7
  for (let i = 0; i < s.length; i++) t = (31 * t + s.charCodeAt(i)) % 4093
  return ALPHA[t % 64]
}

class W {
  bits: number[] = []
  write(v: number, n: number) {
    for (let i = n - 1; i >= 0; i--) this.bits.push((v >> i) & 1)
  }
}
class R {
  pos = 0
  bits: number[]
  constructor(bits: number[]) {
    this.bits = bits
  }
  read(n: number) {
    if (this.pos + n > this.bits.length) throw new Error('código incompleto')
    let v = 0
    for (let i = 0; i < n; i++) v = (v << 1) | this.bits[this.pos++]
    return v
  }
}

function parse(code: string): Parts | null {
  const m = code.match(/^([A-Z]{1,4})(\d{2})?-(\d{3})$/)
  if (!m) return null
  const set = m[2] ? parseInt(m[2], 10) : 0
  const num = parseInt(m[3], 10)
  if ((m[2] && set === 0) || num > 1023) return null
  return { prefix: m[1], set, num }
}

function writeCard(w: W, code: string, qty: number | null, prev: Parts | null): Parts | null {
  const p = parse(code)
  if (!p || p.set > 127 || (qty != null && qty > 4)) {
    if (qty != null) w.write(0, 1)
    w.write(15, 4)
    const s = code.slice(0, 32)
    w.write(s.length - 1, 5)
    for (const ch of s) w.write(ch.charCodeAt(0) & 127, 7)
    if (qty != null) w.write(Math.min(qty, 127), 7)
    return null
  }
  const same = !!prev && prev.prefix === p.prefix && prev.set === p.set
  if (qty != null) w.write(+same, 1)
  if (!same) {
    const f = FAMILIES.indexOf(p.prefix)
    if (f >= 0) w.write(f, 4)
    else {
      w.write(14, 4)
      w.write(p.prefix.length - 1, 2)
      for (const ch of p.prefix) w.write(ch.charCodeAt(0) - 65, 5)
    }
    w.write(p.set, 7)
  }
  w.write(p.num, 10)
  if (qty != null) w.write(qty - 1, 2)
  return p
}

function readCard(r: R, withQty: boolean, prev: Parts | null): { code: string; qty: number; parts: Parts | null } {
  let prefix: string
  let set: number
  if (withQty && r.read(1) === 1) {
    if (!prev) throw new Error('código inválido')
    ;({ prefix, set } = prev)
  } else {
    const f = r.read(4)
    if (f === 15) {
      const len = r.read(5) + 1
      let s = ''
      for (let i = 0; i < len; i++) s += String.fromCharCode(r.read(7))
      return { code: s, qty: withQty ? r.read(7) : 1, parts: null }
    }
    if (f === 14) {
      const len = r.read(2) + 1
      prefix = ''
      for (let i = 0; i < len; i++) prefix += String.fromCharCode(65 + r.read(5))
    } else {
      if (f >= FAMILIES.length) throw new Error('código inválido')
      prefix = FAMILIES[f]
    }
    set = r.read(7)
  }
  const num = r.read(10)
  const code = `${prefix}${set ? String(set).padStart(2, '0') : ''}-${String(num).padStart(3, '0')}`
  return { code, qty: withQty ? r.read(2) + 1 : 1, parts: { prefix, set, num } }
}

export function encodeDeckCode(d: CodeDeck): string {
  const w = new W()
  w.write(+!!d.leader, 1)
  let prev: Parts | null = null
  if (d.leader) prev = writeCard(w, d.leader.toUpperCase(), null, null)
  const entries = d.entries
    .filter((e) => e.qty > 0)
    .map((e) => ({ code: e.code.toUpperCase(), qty: e.qty }))
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))
    .slice(0, 80)
  w.write(entries.length, 7)
  for (const e of entries) prev = writeCard(w, e.code, e.qty, prev)
  while (w.bits.length % 6) w.bits.push(0)
  let s = ''
  for (let i = 0; i < w.bits.length; i += 6) {
    let v = 0
    for (let j = 0; j < 6; j++) v = (v << 1) | w.bits[i + j]
    s += ALPHA[v]
  }
  return '2' + s + check(s)
}

/** Aceita o código puro ou um link com ?d=código. Devolve null se não for um código de deck. */
export function decodeDeckCode(input: string): CodeDeck | null {
  const t = input.trim()
  if (!t || /\s/.test(t)) return null
  const m = t.match(/[?&]d=([A-Za-z0-9_-]+)/)
  const code = m ? m[1] : t
  if (code.length < 3 || code[0] !== '2') return null
  const body = code.slice(1, -1)
  if (check(body) !== code[code.length - 1]) return null
  const bits: number[] = []
  for (const ch of body) {
    const v = ALPHA.indexOf(ch)
    if (v < 0) return null
    for (let k = 5; k >= 0; k--) bits.push((v >> k) & 1)
  }
  try {
    const r = new R(bits)
    let prev: Parts | null = null
    let leader: string | null = null
    if (r.read(1)) {
      const c = readCard(r, false, null)
      leader = c.code
      prev = c.parts
    }
    const n = r.read(7)
    const entries: CodeDeck['entries'] = []
    for (let i = 0; i < n; i++) {
      const c = readCard(r, true, prev)
      prev = c.parts
      entries.push({ code: c.code, qty: c.qty })
    }
    return { leader, entries }
  } catch {
    return null
  }
}
