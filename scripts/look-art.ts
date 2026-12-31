/**
 * Desenha a arte de personalizar a mesa (tapetes, versos de carta e figuras de perfil) em src/assets/look/.
 * Arte própria, sem imagem de terceiros. Uso: npx tsx scripts/look-art.ts
 * Arte nova: desenhe aqui, ponha o id em shared/look.ts, o nome em features/profile/lookArt.ts e a regra em look.css.
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = new URL('../src/assets/look/', import.meta.url)
mkdirSync(OUT, { recursive: true })
const save = (name: string, w: number, h: number, body: string) =>
  writeFileSync(new URL(`${name}.svg`, OUT), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body.replace(/\n\s*/g, '')}</svg>\n`)

/** Sorteio sempre igual: rodar de novo não muda os arquivos. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}
const n = (x: number) => String(Math.round(x * 10) / 10)
const range = (k: number) => Array.from({ length: k }, (_, i) => i)
const grad = (id: string, stops: [number, string][], dir = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${dir}>${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`
const glow = (id: string, c: string, a = 1) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${a}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`

/** Faixa de ondas de um lado ao outro, preenchida até embaixo. */
function wave(w: number, h: number, y: number, amp: number, len: number, shift: number, fill: string, op = 1) {
  let d = `M${n(-len + shift)} ${n(y)}`
  for (let x = -len + shift; x < w + len; x += len) d += `q${n(len / 4)} ${n(-amp)} ${n(len / 2)} 0t${n(len / 2)} 0`
  return `<path d="${d}V${h}H-${len}z" fill="${fill}" opacity="${op}"/>`
}
const star = (cx: number, cy: number, R: number, r: number, k: number, rot = -90) =>
  range(k * 2)
    .map((i) => {
      const a = ((rot + (i * 180) / k) * Math.PI) / 180
      const q = i % 2 ? r : R
      return `${n(cx + q * Math.cos(a))} ${n(cy + q * Math.sin(a))}`
    })
    .join(' ')
function compass(cx: number, cy: number, R: number, a: string, b: string) {
  return `<g fill="none" stroke="${a}"><circle cx="${cx}" cy="${cy}" r="${n(R * 0.72)}" stroke-width="${n(R * 0.02)}"/><circle cx="${cx}" cy="${cy}" r="${n(R * 0.64)}" stroke-width="${n(R * 0.05)}" stroke-dasharray="${n(R * 0.03)} ${n(R * 0.085)}"/></g>
  <polygon points="${star(cx, cy, R * 0.62, R * 0.13, 4, -45)}" fill="${b}"/>
  <polygon points="${star(cx, cy, R, R * 0.16, 4)}" fill="${a}"/>
  <circle cx="${cx}" cy="${cy}" r="${n(R * 0.09)}" fill="${b}"/>`
}
function wheel(cx: number, cy: number, R: number, c: string, hub: string) {
  return `<g stroke="${c}" stroke-linecap="round" fill="none"><g stroke-width="${n(R * 0.1)}">${range(8)
    .map((i) => {
      const a = (i * Math.PI) / 4
      return `<path d="M${n(cx + R * 0.15 * Math.cos(a))} ${n(cy + R * 0.15 * Math.sin(a))}L${n(cx + R * Math.cos(a))} ${n(cy + R * Math.sin(a))}"/>`
    })
    .join('')}</g><circle cx="${cx}" cy="${cy}" r="${n(R * 0.66)}" stroke-width="${n(R * 0.15)}"/></g><circle cx="${cx}" cy="${cy}" r="${n(R * 0.24)}" fill="${c}"/><circle cx="${cx}" cy="${cy}" r="${n(R * 0.1)}" fill="${hub}"/>`
}
function anchor(cx: number, cy: number, s: number, c: string) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><circle cy="-23" r="6"/><path d="M0-17V26M-12-8H12M-25 6C-23 20-12 26 0 28 12 26 23 20 25 6M-31 12-25 5-18 11M31 12 25 5 18 11"/></g>`
}
const flower = (x: number, y: number, r: number, rot: number, c: string, op = 1) =>
  `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)}) scale(${n(r)})" opacity="${op}"><use href="#fl" fill="${c}"/></g>`
const FLOWER = `<g id="fl">${range(5)
  .map((i) => `<path transform="rotate(${i * 72})" d="M0 0C-5-3-5-9-1.500-10.500L0-9 1.500-10.500C5-9 5-3 0 0z"/>`)
  .join('')}</g>`
function boat(x: number, y: number, s: number, hull: string, sail: string) {
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-46 0H48L36 20H-34z" fill="${hull}"/><path d="M-3-78h4V0h-4z" fill="${hull}"/><path d="M4-74C34-60 40-28 36-8H4zM-6-62C-30-44-36-22-34-8H-6z" fill="${sail}"/><path d="M1-90 20-84 1-78z" fill="${hull}"/></g>`
}

// ——————————————————————————————————————————————— tapetes (1600 × 800)
const W = 1600
const H = 800
const stars = (seed: number, k: number, maxY: number, c = '#fff') => {
  const r = rng(seed)
  return `<g fill="${c}">${range(k)
    .map(() => `<circle cx="${n(r() * W)}" cy="${n(r() * maxY)}" r="${n(0.8 + r() * 1.8)}" opacity="${n(0.3 + r() * 0.7)}"/>`)
    .join('')}</g>`
}

save('mat-noite', W, H, `<defs>${grad('s', [[0, '#0a1230'], [0.6, '#1d3a70'], [1, '#3a6a9c']])}${glow('g', '#fff3cf', 0.55)}</defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>${stars(7, 110, 420)}
  <circle cx="1180" cy="210" r="250" fill="url(#g)"/><circle cx="1180" cy="210" r="82" fill="#fff1c9"/><g fill="#ead9a4"><circle cx="1155" cy="190" r="14"/><circle cx="1205" cy="232" r="20"/><circle cx="1212" cy="178" r="8"/></g>
  <path d="M0 470 130 420 210 445 330 380 430 440 560 470z" fill="#13264d"/>
  ${wave(W, H, 470, 16, 300, 0, '#1c4a80')}<g fill="#fff1c9" opacity=".5">${range(9).map((i) => `<rect x="${1180 - 70 + (i % 3) * 14}" y="${490 + i * 22}" width="${140 - i * 9}" height="5" rx="2.500"/>`).join('')}</g>
  ${boat(420, 520, 1.25, '#0b1631', '#d8e4f5')}
  ${wave(W, H, 545, 24, 360, 120, '#163c6b')}${wave(W, H, 640, 30, 440, 40, '#102d54')}${wave(W, H, 730, 34, 520, 200, '#0b2040')}`)

save('mat-poente', W, H, `<defs>${grad('s', [[0, '#3b1c56'], [0.35, '#a33a63'], [0.6, '#ef7d4f'], [1, '#ffc96b']])}${glow('g', '#ffe9a8', 0.8)}</defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>
  <circle cx="800" cy="430" r="330" fill="url(#g)"/><circle cx="800" cy="430" r="125" fill="#ffe7a0"/>
  <g fill="#ffd2a6" opacity=".35"><rect x="140" y="170" width="420" height="16" rx="8"/><rect x="230" y="204" width="260" height="12" rx="6"/><rect x="1040" y="120" width="380" height="16" rx="8"/><rect x="1120" y="154" width="430" height="12" rx="6"/><rect x="980" y="262" width="220" height="12" rx="6"/></g>
  <path d="M0 470V350C120 330 170 400 260 410 340 420 380 450 460 470z" fill="#5a2350"/><path d="M1600 470V380C1500 360 1440 420 1340 430 1270 440 1230 455 1180 470z" fill="#5a2350"/>
  <g stroke="#3d1740" stroke-width="12" fill="none" stroke-linecap="round"><path d="M190 420C200 340 180 290 215 230"/><path d="M215 230C180 205 140 215 120 245M215 230C190 185 150 175 125 185M215 230C225 185 265 170 290 185M215 230C260 210 295 230 305 262M215 230C240 240 250 270 245 295"/></g>
  <g stroke="#4a1b46" stroke-width="5" fill="none" stroke-linecap="round"><path d="M560 230q18-20 36 0q18-20 36 0M650 180q14-15 28 0q14-15 28 0M1010 330q14-15 28 0q14-15 28 0"/></g>
  ${wave(W, H, 470, 12, 280, 0, '#a1405c')}<g fill="#ffe7a0" opacity=".6">${range(10).map((i) => `<rect x="${800 - 110 + i * 9 + (i % 2) * 14}" y="${484 + i * 20}" width="${220 - i * 18}" height="6" rx="3"/>`).join('')}</g>
  ${wave(W, H, 560, 22, 380, 90, '#7a2f58')}${wave(W, H, 650, 28, 460, 10, '#57224d')}${wave(W, H, 735, 32, 540, 210, '#391740')}`)

{
  const r = rng(21)
  const coast = (cx: number, cy: number, R: number, k = 22) => {
    const p = range(k).map((i) => {
      const a = (i / k) * Math.PI * 2
      const q = R * (0.72 + r() * 0.5)
      return [cx + q * 1.35 * Math.cos(a), cy + q * Math.sin(a)] as const
    })
    const m = p.map((a, i) => [(a[0] + p[(i + 1) % k][0]) / 2, (a[1] + p[(i + 1) % k][1]) / 2] as const)
    return `M${n(m[k - 1][0])} ${n(m[k - 1][1])}${p.map((a, i) => `Q${n(a[0])} ${n(a[1])} ${n(m[i][0])} ${n(m[i][1])}`).join('')}z`
  }
  const land = [coast(250, 210, 130), coast(1330, 560, 170), coast(760, 640, 90), coast(900, 170, 75), coast(120, 660, 80)].join('')
  save('mat-mapa', W, H, `<defs><radialGradient id="p" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#d9bd86"/><stop offset=".65" stop-color="#bb9258"/><stop offset="1" stop-color="#6f4a26"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#p)"/>
  <g stroke="#6b4522" stroke-width="1.500" opacity=".32">${range(16).map((i) => { const a = (i * Math.PI) / 8; return `<path d="M1210 230L${n(1210 + 1900 * Math.cos(a))} ${n(230 + 1900 * Math.sin(a))}"/>` }).join('')}</g>
  <path d="${land}" fill="none" stroke="#7d5a30" stroke-width="22" opacity=".25"/><path d="${land}" fill="#a87a43" stroke="#5a3a1b" stroke-width="4"/>
  <g fill="#6b4522"><path d="M200 220 235 160 270 220zM250 225 280 178 312 225zM1290 540 1330 470 1372 540zM1350 552 1382 500 1416 552z"/></g>
  <g fill="none" stroke="#7a2a1c" stroke-width="7" stroke-linecap="round" stroke-dasharray="20 18"><path d="M330 260C470 380 470 520 640 560S880 460 940 380 1100 420 1180 520"/></g>
  <path d="M1200 520 1240 560M1240 520 1200 560" stroke="#8f2416" stroke-width="13" stroke-linecap="round"/>
  ${compass(1210, 230, 135, '#6b3f1c', '#8f2416')}
  <g fill="none" stroke="#6b4522" stroke-width="4" stroke-linecap="round" opacity=".6"><path d="M560 300q14-14 28 0t28 0t28 0M480 700q14-14 28 0t28 0t28 0M1010 700q14-14 28 0t28 0t28 0M620 110q14-14 28 0t28 0"/></g>
  <rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="#5a3a1b" stroke-width="5"/><rect x="36" y="36" width="${W - 72}" height="${H - 72}" fill="none" stroke="#5a3a1b" stroke-width="2"/>`)
}

{
  const cloud = (x: number, y: number, s: number, c: string) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${c}"><circle cx="-90" cy="10" r="52"/><circle cx="-30" cy="-18" r="70"/><circle cx="50" cy="-8" r="62"/><circle cx="112" cy="16" r="44"/><rect x="-142" y="10" width="298" height="52" rx="26"/></g>`
  save('mat-tempestade', W, H, `<defs>${grad('s', [[0, '#141826'], [0.55, '#39465f'], [1, '#6d8296']])}${glow('g', '#cfe6ff', 0.55)}</defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/><ellipse cx="1060" cy="250" rx="430" ry="330" fill="url(#g)"/>
  ${cloud(260, 130, 1.700, '#262d40')}${cloud(1360, 120, 1.900, '#262d40')}${cloud(740, 70, 2, '#1c2233')}${cloud(1060, 130, 1.500, '#2e374d')}
  <path d="M1075 200 1010 320 1062 318 1000 450 1130 290 1076 292 1125 200z" fill="#ffe98a"/><path d="M420 220 385 292 416 290 380 370 458 272 424 274 452 220z" fill="#ffe98a" opacity=".75"/>
  <g stroke="#b9cbe0" stroke-width="2" opacity=".22">${(() => { const r = rng(5); return range(90).map(() => { const x = r() * W, y = 150 + r() * 420; return `<path d="M${n(x)} ${n(y)}l-14 44"/>` }).join('') })()}</g>
  ${wave(W, H, 500, 46, 420, 60, '#2f4c66')}
  <g transform="rotate(-9 700 520)">${boat(700, 505, 1.300, '#10151f', '#c9d3df')}</g>
  ${wave(W, H, 580, 58, 500, 260, '#22394f')}${wave(W, H, 680, 60, 580, 80, '#172a3d')}
  <g fill="none" stroke="#dcebf7" stroke-width="7" stroke-linecap="round" opacity=".55"><path d="M250 548q60-50 120-14M1230 560q70-52 130-10M860 640q70-50 130-8M100 660q60-44 110-6"/></g>`)
}

{
  const r = rng(12)
  const coral = (x: number, h: number, c: string) => `<g transform="translate(${x} ${H})" stroke="${c}" stroke-width="22" stroke-linecap="round" fill="none"><path d="M0 0V-${h}M0-${n(h * 0.35)}C-50-${n(h * 0.45)}-52-${n(h * 0.6)}-50-${n(h * 0.8)}M0-${n(h * 0.5)}C46-${n(h * 0.58)}50-${n(h * 0.7)}46-${n(h * 0.92)}"/></g>`
  const fish = (x: number, y: number, s: number, c: string) => `<g transform="translate(${x} ${y}) scale(${s} ${Math.abs(s)})"><path d="M-40 0C-20-26 20-26 38 0 20 26-20 26-40 0zM34 0 62-20V20z" fill="${c}"/><circle cx="-22" cy="-4" r="4" fill="#0b2a3a"/></g>`
  save('mat-recife', W, H, `<defs>${grad('s', [[0, '#2fb6b8'], [0.45, '#14748f'], [1, '#0a2f55']])}${grad('l', [[0, '#e8fff6'], [1, '#e8fff6']])}<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6fff5" stop-opacity=".4"/><stop offset="1" stop-color="#e6fff5" stop-opacity="0"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>
  <g fill="url(#r)"><path d="M260 0H400L240 620H20zM620 0H700L720 700H520zM900 0H1060L1240 660H980zM1280 0H1360L1640 600H1500z"/></g>
  <path d="M0 800V650C160 600 300 690 470 670S800 610 980 660 1400 620 1600 660V800z" fill="#0b3f62"/><path d="M0 800V720C220 690 380 760 640 730S1100 710 1300 745 1500 720 1600 735V800z" fill="#082b49"/>
  ${coral(150, 190, '#e2657a')}${coral(330, 120, '#f0a24a')}${coral(1290, 210, '#c25a9e')}${coral(1470, 150, '#f0a24a')}${coral(800, 95, '#e2657a')}
  <g stroke="#1f8f6b" stroke-width="13" stroke-linecap="round" fill="none"><path d="M480 800C450 740 510 700 480 630M520 800C500 750 550 720 530 670M1120 800C1090 740 1150 700 1120 620M1160 800C1140 760 1180 730 1165 690"/></g>
  ${fish(520, 300, 1.200, '#ffc857')}${fish(610, 350, 0.900, '#ffc857')}${fish(1080, 420, -1.300, '#ff8a5c')}${fish(980, 210, -0.900, '#ff8a5c')}${fish(260, 440, 0.800, '#bfe9ff')}
  <g fill="none" stroke="#dffcff" stroke-width="3" opacity=".55">${range(34).map(() => `<circle cx="${n(r() * W)}" cy="${n(60 + r() * 600)}" r="${n(4 + r() * 13)}"/>`).join('')}</g>`)
}

{
  const r = rng(33)
  const tones = ['#7a4a26', '#6d4021', '#84522b', '#74451f', '#653a1c']
  const rows = range(8)
    .map((i) => {
      const y = i * 100
      const cut = 200 + r() * 1200
      const grain = range(5).map(() => { const x = r() * W, yy = y + 14 + r() * 72; return `<path d="M${n(x)} ${n(yy)}q${n(60 + r() * 120)} ${n(-8 + r() * 16)} ${n(180 + r() * 260)} 0"/>` }).join('')
      const nail = [cut - 22, cut + 22].flatMap((x) => [y + 24, y + 76].map((yy) => `<circle cx="${n(x)}" cy="${yy}" r="5"/>`)).join('')
      return `<rect y="${y}" width="${W}" height="100" fill="${tones[i % 5]}"/><g fill="none" stroke="#4a2a12" stroke-width="3" opacity=".55">${grain}</g><path d="M0 ${y}H${W}M${n(cut)} ${y}v100" stroke="#3a1f0c" stroke-width="6"/><g fill="#2c1808">${nail}</g>`
    })
    .join('')
  save('mat-conves', W, H, `${rows}
  <g fill="none" stroke-linecap="round"><path d="M-20 60C260 130 300 10 560 60S900 120 1180 50 1500 90 1640 50" stroke="#3a1f0c" stroke-width="34" opacity=".5" transform="translate(0 9)"/><path d="M-20 60C260 130 300 10 560 60S900 120 1180 50 1500 90 1640 50" stroke="#d8b878" stroke-width="24"/><path d="M-20 60C260 130 300 10 560 60S900 120 1180 50 1500 90 1640 50" stroke="#9a7a42" stroke-width="24" stroke-dasharray="4 16"/></g>
  <g opacity=".9">${wheel(1250, 470, 230, '#3c210e', '#d8a94a')}<circle cx="1250" cy="470" r="152" fill="none" stroke="#d8a94a" stroke-width="5"/></g>${anchor(330, 500, 5, '#3c210e')}`)
}

{
  const r = rng(44)
  save('mat-cerejeira', W, H, `<defs>${grad('s', [[0, '#3a2354'], [0.5, '#8a4a7d'], [1, '#e79ab0']])}${glow('g', '#ffe9ef', 0.7)}${FLOWER}</defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="560" cy="300" r="300" fill="url(#g)"/><circle cx="560" cy="300" r="120" fill="#fff0f0"/>
  <path d="M260 800 620 400 700 440 760 390 1180 800z" fill="#5b3a78"/><path d="M620 400 700 440 760 390 850 478 790 465 740 500 690 470 640 500 545 484z" fill="#f6dfe8"/><path d="M0 800V700C300 640 520 740 820 700S1400 660 1600 720V800z" fill="#4a2c62"/>
  <g stroke="#2e1a33" fill="none" stroke-linecap="round"><path d="M1620 40C1480 90 1360 90 1230 170S1040 250 930 240" stroke-width="26"/><path d="M1370 95C1330 170 1340 230 1290 300M1200 188C1160 160 1110 150 1060 160M1470 80C1480 150 1520 190 1510 270" stroke-width="13"/></g>
  ${range(64).map(() => { const t = r(); const x = 920 + t * 680, y = 245 - t * 200 + (r() - 0.45) * 190; return flower(x, y, 2 + r() * 2, r() * 72, r() > 0.5 ? '#ffc3d6' : '#ff9dbd') }).join('')}
  ${range(46).map(() => `<ellipse cx="${n(r() * W)}" cy="${n(120 + r() * 660)}" rx="9" ry="5" transform="rotate(${n(r() * 180)} 800 400)" fill="#ffd0de" opacity="${n(0.4 + r() * 0.5)}"/>`).join('')}`)
}

save('mat-ouro', W, H, `<defs><radialGradient id="s" cx=".5" cy=".5" r=".7"><stop offset="0" stop-color="#2a2a33"/><stop offset="1" stop-color="#0c0c11"/></radialGradient>${grad('o', [[0, '#f6dc8c'], [0.5, '#c8963a'], [1, '#8d6220']])}</defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>
  <g stroke="#c8963a" stroke-width="2" opacity=".28">${range(48).map((i) => { const a = (i * Math.PI) / 24; return `<path d="M${n(800 + 210 * Math.cos(a))} ${n(400 + 210 * Math.sin(a))}L${n(800 + 1000 * Math.cos(a))} ${n(400 + 1000 * Math.sin(a))}"/>` }).join('')}</g>
  <g fill="none" stroke="#c8963a" stroke-width="4"><circle cx="800" cy="400" r="205"/><circle cx="800" cy="400" r="190" stroke-width="1.500"/><rect x="26" y="26" width="1548" height="748"/><rect x="42" y="42" width="1516" height="716" stroke-width="1.500"/>
  ${[[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]].map(([x, y, a, b]) => `<g transform="translate(${x} ${y}) scale(${a} ${b})"><path d="M42 210A168 168 0 0 0 210 42M42 170A128 128 0 0 0 170 42M42 130A88 88 0 0 0 130 42M42 90A48 48 0 0 0 90 42"/></g>`).join('')}</g>
  ${compass(800, 400, 165, '#d6a545', '#7a531a')}`)

// ——————————————————————————————————————————————— versos (300 × 420), em pé e deitado
function back(name: string, body: string) {
  save(`back-${name}`, 300, 420, body)
  save(`back-${name}-h`, 420, 300, `<g transform="translate(420 0) rotate(90)">${body}</g>`)
}
const frame = (c: string, w = 5) => `<rect x="14" y="14" width="272" height="392" rx="12" fill="none" stroke="${c}" stroke-width="${w}"/><rect x="24" y="24" width="252" height="372" rx="7" fill="none" stroke="${c}" stroke-width="1.500"/>`

back('bussola', `<defs><radialGradient id="s"><stop offset="0" stop-color="#2b5596"/><stop offset="1" stop-color="#0d1c3c"/></radialGradient></defs><rect width="300" height="420" fill="url(#s)"/>
  <g stroke="#e0b252" stroke-width="1" opacity=".35">${range(24).map((i) => { const a = (i * Math.PI) / 12; return `<path d="M${n(150 + 112 * Math.cos(a))} ${n(210 + 112 * Math.sin(a))}L${n(150 + 260 * Math.cos(a))} ${n(210 + 260 * Math.sin(a))}"/>` }).join('')}</g>${frame('#e0b252')}${compass(150, 210, 100, '#f0c767', '#a8741f')}`)
{
  const scales = range(16).flatMap((y) => range(8).map((x) => `<use href="#e" x="${x * 50 - (y % 2 ? 25 : 0)}" y="${y * 28 - 6}"/>`)).join('')
  back('ondas', `<defs><g id="e"><circle r="25" fill="#0f6f7c"/><g fill="none" stroke="#bdf0e6" stroke-width="2.500"><circle r="24"/><circle r="16"/><circle r="8"/></g></g></defs><rect width="300" height="420" fill="#0b4a5c"/>${scales}
  <rect x="7" y="7" width="286" height="406" rx="14" fill="none" stroke="#0a3947" stroke-width="16"/>${frame('#bdf0e6', 4)}<circle cx="150" cy="210" r="62" fill="#0a3947" stroke="#bdf0e6" stroke-width="5"/>${anchor(150, 209, 1.300, '#e9fffa')}`)
}
back('tesouro', `<defs><radialGradient id="s" r=".8"><stop offset="0" stop-color="#e2c78f"/><stop offset="1" stop-color="#9a6e38"/></radialGradient></defs><rect width="300" height="420" fill="url(#s)"/>
  <path d="M60 120C90 80 150 100 160 140S120 200 90 190 40 160 60 120zM170 290C200 260 256 280 252 324S200 370 176 350 150 315 170 290z" fill="#b98a4c" stroke="#5a3a1b" stroke-width="3"/><path d="M84 160 104 122 124 160z" fill="#6b4522"/>
  <path d="M112 180C190 200 90 270 150 290S190 300 212 318" fill="none" stroke="#7a2a1c" stroke-width="6" stroke-linecap="round" stroke-dasharray="13 12"/><path d="M200 306 226 332M226 306 200 332" stroke="#8f2416" stroke-width="10" stroke-linecap="round"/>
  ${compass(215, 105, 46, '#6b3f1c', '#8f2416')}<g fill="none" stroke="#6b4522" stroke-width="3" stroke-linecap="round" opacity=".7"><path d="M50 270q9-9 18 0t18 0t18 0M60 350q9-9 18 0t18 0"/></g>${frame('#5a3a1b')}`)
back('leme', `${range(6).map((i) => `<rect x="${i * 50}" width="50" height="420" fill="${['#6b3b1d', '#7a4724', '#63361a'][i % 3]}"/><path d="M${i * 50} 0V420" stroke="#341a09" stroke-width="3"/>`).join('')}<circle cx="150" cy="210" r="116" fill="#3a1e0c" opacity=".45"/>${wheel(150, 210, 108, '#e0ad55', '#6b3b1d')}${frame('#e0ad55')}`)
{
  const r = rng(9)
  const pts = [[80, 120], [130, 90], [175, 140], [225, 110], [150, 205], [95, 260], [160, 300], [220, 270], [205, 345]]
  back('estrelas', `<defs>${grad('s', [[0, '#1a1147'], [0.6, '#472a86'], [1, '#8a3f94']])}</defs><rect width="300" height="420" fill="url(#s)"/><g fill="#fff">${range(80).map(() => `<circle cx="${n(r() * 300)}" cy="${n(r() * 420)}" r="${n(0.6 + r() * 1.500)}" opacity="${n(0.3 + r() * 0.7)}"/>`).join('')}</g>
  <path d="M${pts.slice(0, 4).map((p) => p.join(' ')).join('L')}M${[pts[2], pts[4], pts[5], pts[6], pts[7]].map((p) => p.join(' ')).join('L')}M${[pts[6], pts[8]].map((p) => p.join(' ')).join('L')}" fill="none" stroke="#cdbdff" stroke-width="2" opacity=".8"/>
  ${pts.map(([x, y], i) => `<polygon points="${star(x, y, i % 3 ? 11 : 17, i % 3 ? 3 : 4.500, 4)}" fill="#fff3c4"/>`).join('')}${frame('#cdbdff')}`)
}
back('sol', `<rect width="300" height="420" fill="#14504a"/><g fill="#1b6359">${range(16).map((i) => { const a = (i * Math.PI) / 8, b = a + Math.PI / 16; return `<path d="M150 210L${n(150 + 400 * Math.cos(a))} ${n(210 + 400 * Math.sin(a))}L${n(150 + 400 * Math.cos(b))} ${n(210 + 400 * Math.sin(b))}z"/>` }).join('')}</g>
  <circle cx="150" cy="210" r="78" fill="#ffd06a"/><circle cx="150" cy="210" r="78" fill="none" stroke="#fff0c2" stroke-width="5"/><clipPath id="c"><circle cx="150" cy="210" r="75"/></clipPath><g clip-path="url(#c)">${wave(300, 300, 222, 13, 60, 0, '#2f9c8a')}${wave(300, 300, 246, 13, 70, 20, '#14504a')}</g>${frame('#ffd98a')}`)
{
  const r = rng(18)
  back('flores', `<defs>${FLOWER}</defs><rect width="300" height="420" fill="#3b2450"/>${range(11).flatMap((y) => range(7).map((x) => flower(x * 52 + (y % 2 ? 0 : 26) - 6, y * 42 + 2, 1.500 + r() * 0.9, r() * 72, ['#ff9dbd', '#ffc3d6', '#c98bd6'][(x + y) % 3], 0.9))).join('')}
  <rect x="7" y="7" width="286" height="406" rx="14" fill="none" stroke="#2a1839" stroke-width="16"/>${frame('#ffd0de', 4)}<circle cx="150" cy="210" r="60" fill="#2a1839" stroke="#ffd0de" stroke-width="5"/>${flower(150, 212, 4.300, 0, '#ff9dbd')}<circle cx="150" cy="212" r="7" fill="#ffe08a"/>`)
}

// Verso de quem não escolheu nenhum e carta de DON!!: também desenhados aqui, sem nada da arte oficial.
back('padrao', `<defs>${grad('s', [[0, '#23447f'], [1, '#0f1c3a']])}</defs><rect width="300" height="420" fill="url(#s)"/><g fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="10">${range(9).map((i) => `<path d="M${i * 90 - 300} 420L${i * 90 + 120} 0"/>`).join('')}</g>
  <g stroke="#fff" stroke-width="7"><rect x="82" y="142" width="84" height="120" rx="12" fill="#e0483e" transform="rotate(-14 124 202)"/><rect x="136" y="142" width="84" height="120" rx="12" fill="#f2b134" transform="rotate(10 178 202)"/></g>${frame('#f2b134')}`)
save('don', 120, 168, `<defs>${grad('g', [[0, '#3a3f52'], [1, '#14161f']])}</defs><rect width="120" height="168" rx="8" fill="url(#g)"/><rect x="6" y="6" width="108" height="156" rx="6" fill="none" stroke="#f2b134" stroke-width="4"/><circle cx="60" cy="74" r="34" fill="#f2b134"/><path d="M60 52v44M38 74h44" stroke="#14161f" stroke-width="10" stroke-linecap="round"/><path d="M30 134h60" stroke="#f2b134" stroke-width="8" stroke-linecap="round"/>`)

// ——————————————————————————————————————————————— figuras de perfil (96 × 96)
const avatar = (name: string, a: string, b: string, body: string) => save(`avatar-${name}`, 96, 96, `<defs>${grad('b', [[0, a], [1, b]], 'x1="0" y1="0" x2="1" y2="1"')}<clipPath id="c"><circle cx="48" cy="48" r="48"/></clipPath></defs><g clip-path="url(#c)"><rect width="96" height="96" fill="url(#b)"/>${body}</g>`)

avatar('ancora', '#2d6fb8', '#143466', anchor(48, 47, 0.95, '#f3f7ff'))
avatar('leme', '#d99a3d', '#8a4d1a', wheel(48, 48, 34, '#3a1d0a', '#ffd88a'))
avatar('bussola', '#24406f', '#0f1c38', compass(48, 48, 38, '#f0c767', '#e0584a'))
avatar('navio', '#ffb867', '#d9574c', `<circle cx="68" cy="34" r="13" fill="#ffe9b0"/><g>${boat(46, 66, 0.560, '#4a1f2b', '#fff6e8')}</g>${wave(96, 96, 75, 5, 28, 0, '#7a2c44')}`)
avatar('farol', '#1c2f5e', '#3f6fa3', `<path d="M48 30 0 14V46z" fill="#ffe9a0" opacity=".65"/><path d="M48 30 96 14V46z" fill="#ffe9a0" opacity=".65"/><path d="M39 38h18l6 42H33z" fill="#f6f1ea"/><path d="M37.500 50h21l1.500 11H36zM34.500 71h27l1.300 9H33z" fill="#d8483f"/><rect x="40" y="24" width="16" height="14" fill="#ffd45e"/><path d="M36 24 48 13 60 24zM36 37h24v4H36z" fill="#26324a"/><path d="M12 96C20 78 76 78 84 96z" fill="#16233f"/>`)
avatar('baleia', '#8fdcec', '#2f8fb8', `<path d="M16 54C16 36 34 30 50 34 64 38 68 48 78 46 82 42 79 34 74 31 82 29 87 33 88 38 91 33 96 33 98 36 96 44 90 48 86 52 82 70 62 76 44 74 26 73 16 66 16 54z" fill="#1c4672"/><path d="M17 58C30 66 50 66 62 58 58 72 46 75 40 74 26 73 18 66 17 58z" fill="#e4f4fa"/><circle cx="31" cy="51" r="3" fill="#fff"/><path d="M38 28C38 20 32 18 28 20M38 28C38 20 44 18 48 20" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>`)
avatar('polvo', '#5a3a9a', '#2a1a55', `<g fill="none" stroke="#ff8a7a" stroke-width="9" stroke-linecap="round"><path d="M32 54C24 62 28 72 16 74M40 60C36 70 42 78 32 84M56 60C60 70 54 78 64 84M64 54C72 62 68 72 80 74"/></g><path d="M48 16C32 16 25 28 26 40 27 48 30 54 32 60H64C66 54 69 48 70 40 71 28 64 16 48 16z" fill="#ff8a7a"/><circle cx="40" cy="43" r="6" fill="#fff"/><circle cx="56" cy="43" r="6" fill="#fff"/><circle cx="41" cy="44" r="3" fill="#2a1a55"/><circle cx="55" cy="44" r="3" fill="#2a1a55"/><path d="M43 53q5 4 10 0" stroke="#8c2f3a" stroke-width="2.500" fill="none" stroke-linecap="round"/>`)
avatar('tubarao', '#3aa7b8', '#0f4a68', `<path d="M10 58C24 40 46 36 62 42L56 22C68 26 75 36 77 47L92 38C90 50 90 58 93 68L76 60C58 74 28 74 10 58z" fill="#dfe8ee"/><path d="M10 58C28 62 52 64 74 60 56 74 28 74 10 58z" fill="#fff"/><circle cx="27" cy="52" r="3" fill="#12303f"/><path d="M44 50v9M49 49v10M54 49v9" stroke="#7b929f" stroke-width="2.500" stroke-linecap="round"/><path d="M19 61 23 65 27 62 31 67 35 63" stroke="#12303f" stroke-width="2" fill="none"/>`)
avatar('gaivota', '#7fc3f0', '#dff2ff', `<path d="M4 40C16 26 32 30 44 46 52 28 70 18 92 24 78 28 68 38 62 52 60 64 50 70 38 68L22 74 28 62C32 58 32 54 28 48 22 42 14 40 4 40z" fill="#fff" stroke="#4a6a86" stroke-width="2.500" stroke-linejoin="round"/><path d="M92 24C82 22 74 24 68 28L74 32C80 27 86 25 92 24z" fill="#4a6a86"/><path d="M60 54 74 57 60 61z" fill="#f2a33a"/><circle cx="56" cy="55" r="2" fill="#26324a"/>`)
avatar('bau', '#4a2f7a', '#1f1440', `<g fill="#ffe08a"><polygon points="${star(24, 24, 7, 2, 4)}"/><polygon points="${star(74, 20, 9, 2.500, 4)}"/></g><path d="M18 46C18 30 30 27 48 27S78 30 78 46z" fill="#a8652b"/><path d="M22 46h52l-6-7H28z" fill="#ffd45e"/><rect x="18" y="46" width="60" height="30" rx="3" fill="#8a4d1f"/><path d="M18 46h60v6H18zM26 29v17h6V28zM64 28v18h6V29zM26 52h6v24h-6zM64 52h6v24h-6z" fill="#e0ad55"/><rect x="42" y="46" width="12" height="14" rx="2" fill="#ffe9a8"/><circle cx="48" cy="52" r="2.500" fill="#4a2a12"/>`)
avatar('ilha', '#ffd98a', '#ff8f6b', `<circle cx="70" cy="28" r="12" fill="#fff3cf"/><path d="M44 66C48 52 44 42 50 30" stroke="#7a4a26" stroke-width="6" fill="none" stroke-linecap="round"/><g fill="none" stroke="#2f8f5a" stroke-width="7" stroke-linecap="round"><path d="M50 30C40 22 30 25 25 33M50 30C44 18 34 14 28 16M50 30C54 18 64 15 71 18M50 30C60 25 69 31 71 39"/></g><path d="M18 74C26 60 66 60 76 74z" fill="#f0cf8a"/>${wave(96, 96, 74, 4, 26, 0, '#1f7f9c')}`)
avatar('onda', '#f6ead2', '#e6c48f', `<circle cx="66" cy="30" r="14" fill="#d8483f"/><path d="M0 96V70C10 40 34 26 56 38 68 45 68 58 58 60 60 52 50 48 44 54 36 64 52 80 96 76V96z" fill="#1f4f86"/><path d="M4 70C14 44 36 32 54 42" stroke="#7fb4dc" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="#fff"><circle cx="56" cy="39" r="5"/><circle cx="63" cy="46" r="5"/><circle cx="64" cy="54" r="4.500"/><circle cx="59" cy="60" r="4"/><circle cx="47" cy="35" r="4"/></g>`)
