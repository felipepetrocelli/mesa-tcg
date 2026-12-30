// Desenhos próprios: cartas inventadas, sem arte, logotipo ou moldura de nenhum jogo.
const FIG = {
  sol: '<circle r="19"/><g stroke-width="6" stroke-linecap="round">' + [0,45,90,135,180,225,270,315].map(a=>`<path d="M0-29V-38" transform="rotate(${a})"/>`).join('') + '</g>',
  onda: '<path d="M-40 14C-26-30 14-38 30-10 14-16 6-2 18 10 28 18 38 14 42 10V32H-40Z"/>',
  folha: '<path d="M-28 30C-40-14-4-38 34-34 38 6 12 38-28 30Z"/><path d="M-32 36 14-14" stroke="#fff8" stroke-width="5"/>',
  raio: '<path d="M10-40-26 8H-4L-12 40 26-10H4Z"/>',
  lua: '<path d="M14-36A38 38 0 1 0 34 20 30 30 0 1 1 14-36Z"/>',
  pico: '<path d="M-44 32-12-26 6 4 18-12 44 32Z"/>',
}
const COR = { sol:['#ffd77a','#d9622b'], onda:['#8fd0ff','#1f5fae'], folha:['#b9e58a','#2d7a4c'], raio:['#fff0a0','#c58a12'], lua:['#d5c2ff','#5b3fa3'], pico:['#ffb3a6','#a8342d'] }
function carta(x, y, f, o = {}) {
  const [c, d] = COR[f], s = o.s || 1
  const box = o.lida ? `<rect x="-71" y="-95" width="142" height="190" rx="15" fill="none" stroke="#f2b134" stroke-width="7"/>` : ''
  return `<g transform="translate(${x} ${y}) rotate(${o.r || 0}) scale(${s})"><rect x="-58" y="-78" width="124" height="166" rx="10" fill="#0005"/><rect x="-62" y="-85" width="124" height="170" rx="10" fill="#fbf7ec"/><rect x="-54" y="-77" width="108" height="100" rx="6" fill="${d}"/><g transform="translate(0 -27)" fill="${c}" stroke="${c}">${FIG[f]}</g><rect x="-54" y="33" width="70" height="11" rx="4" fill="${d}"/><rect x="-54" y="52" width="108" height="7" rx="3" fill="#b9b3a3"/><rect x="-54" y="66" width="84" height="7" rx="3" fill="#b9b3a3"/>${box}</g>`
}
const verso = (x, y, r = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><rect x="-54" y="-73" width="124" height="170" rx="10" fill="#0005"/><rect x="-62" y="-85" width="124" height="170" rx="10" fill="#17305c" stroke="#f6f7fb" stroke-width="6"/><circle r="26" fill="none" stroke="#f2b134" stroke-width="6"/></g>`
const vivo = (x, y) => `<g transform="translate(${x} ${y})"><rect width="164" height="56" rx="14" fill="#c9362c"/><circle cx="30" cy="28" r="10" fill="#fff"/><text x="52" y="39" font-family="Barlow" font-weight="700" font-size="31" fill="#fff">Ao vivo</text></g>`
const svg = (h, x) => `<svg viewBox="0 0 1080 ${h}">${x}</svg>`
const mesa = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="30" fill="${c}" stroke="#ffffff30" stroke-width="4"/>`
const ARTE = {
  capa: svg(620, mesa(-60, 0, 760, 290, '#2f6b5c') + mesa(380, 330, 760, 290, '#8a4a34')
    + carta(100, 145, 'folha', {r:-5}) + carta(265, 148, 'sol', {r:3}) + carta(430, 143, 'lua', {r:-2}) + verso(600, 148, 4)
    + verso(480, 478, -4) + carta(650, 475, 'onda', {lida:1}) + carta(815, 475, 'raio', {lida:1}) + carta(980, 475, 'pico', {lida:1})
    + vivo(178, 446)),
  camera: svg(650, mesa(90, 270, 900, 360, '#2f6b5c')
    + '<path d="M540 92 180 270H900Z" fill="#f2b134" opacity=".16"/><path d="M540 92 180 270M540 92 900 270" stroke="#f2b134" stroke-width="5" stroke-dasharray="16 14"/>'
    + '<path d="M540 0V60" stroke="#a9b6d2" stroke-width="16"/><rect x="450" y="34" width="180" height="84" rx="26" fill="#f6f7fb"/><circle cx="540" cy="76" r="27" fill="#0b1426"/><circle cx="540" cy="76" r="11" fill="#5f8fdc"/><circle cx="602" cy="60" r="8" fill="#c9362c"/>'
    + verso(200, 450, -3, 1.15) + carta(375, 450, 'sol', {r:2, s:1.15}) + carta(550, 450, 'onda', {r:-3, s:1.15}) + carta(725, 450, 'folha', {r:4, s:1.15}) + carta(890, 450, 'lua', {r:-2, s:1.15})),
  leitura: svg(660, mesa(-40, 20, 640, 620, '#8a4a34') + carta(135, 190, 'pico', {r:-4, s:1.2}) + carta(135, 460, 'folha', {r:3, s:1.2}) + carta(390, 330, 'raio', {lida:1, s:2})
    + '<path d="M535 330H630" stroke="#f2b134" stroke-width="7"/><rect x="630" y="90" width="386" height="480" rx="28" fill="#0b1426" stroke="#f2b134" stroke-width="5"/>'
    + '<g font-family="Barlow" fill="#f6f7fb"><text x="664" y="156" font-weight="700" font-size="44">Raio da Manhã</text><g font-size="35" fill="#d5dcec"><text x="664" y="212">Carta de exemplo</text><text x="664" y="300" fill="#f2b134" font-weight="700">Ao jogar:</text><text x="664" y="348">compre 1 carta e</text><text x="664" y="394">escolha um</text><text x="664" y="440">personagem do</text><text x="664" y="486">oponente.</text></g></g>'),
  contador: svg(640, mesa(380, 20, 760, 600, '#2f6b5c') + carta(510, 190, 'lua', {r:-2, s:1.25}) + carta(705, 190, 'sol', {r:3, s:1.25}) + carta(900, 190, 'onda', {r:-3, s:1.25}) + carta(610, 460, 'pico', {r:2, s:1.25}) + verso(830, 460, -3, 1.25)
    + [['Vida','4','#ff8a7d'],['DON!!','6/10','#f6f7fb'],['Relógio','24:10','#f6f7fb']].map(([a,b,c],i)=>`<g transform="translate(60 ${50+i*186})"><rect width="350" height="160" rx="24" fill="#0b1426" stroke="#f2b134" stroke-width="5"/><text x="30" y="52" font-family="Barlow" font-size="36" fill="#a9b6d2">${a}</text><text x="30" y="136" font-family="Barlow" font-weight="700" font-size="78" fill="${c}">${b}</text></g>`).join('')),
}
document.querySelectorAll('[data-arte]').forEach(e => { e.classList.add('arte'); e.innerHTML = ARTE[e.dataset.arte] })
document.querySelectorAll('section').forEach(s => {
  const n = s.dataset.n
  s.insertAdjacentHTML('beforeend', `<div class="pe"><span class="marca">PLAYMAT <b>LIVE</b></span><span>@felpi_tcg${n ? ' · ' + n : ''}</span></div>`)
})
