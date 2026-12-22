/**
 * Celular e tablet: o mesmo texto fala em tocar e segurar, não em clicar e passar o mouse.
 * Vale para o texto já no idioma de quem usa (ver tr() em index.ts).
 */
const PT: [RegExp, string][] = [
  [/\bduplo clique ou botão direito\b/g, 'dois toques ou segurar'],
  [/\bDuplo clique\b/g, 'Tocar duas vezes'],
  [/\bduplo clique\b/g, 'dois toques'],
  [/\b([Cc])lic(ar|ando|ou|a)\b/g, '$1#$2'],
  [/C#(?=ar|an|ou|a)/g, 'Toc'],
  [/c#(?=ar|an|ou|a)/g, 'toc'],
  [/\bcliques\b/g, 'toques'],
  [/\bclique:/g, 'toque:'],
  [/\b(C|c)lique\b/g, '$1#'],
  [/C#/g, 'Toque'],
  [/c#/g, 'toque'],
  [/\bPasse o mouse \(no celular, segure\)/g, 'Segure'],
  [/\b([Pp])asse o mouse (?!\()(?:sobre )?/g, '$1#'],
  [/P#/g, 'Segure '],
  [/p#/g, 'segure '],
]
const EN: [RegExp, string][] = [
  [/\bDouble[- ]click\b/g, 'Double-tap'],
  [/\bdouble[- ]click\b/g, 'double-tap'],
  [/\bClick\b/g, 'Tap'],
  [/\bclick(s?)\b/g, 'tap$1'],
  [/\bHover over\b/g, 'Hold'],
  [/\bhover over\b/g, 'hold'],
]

export function touchWords(t: string, en: boolean): string {
  if (!/cli(qu|ck|c[ao])|mouse|hover/i.test(t)) return t
  return (en ? EN : PT).reduce((x, [re, to]) => x.replace(re, to), t)
}
