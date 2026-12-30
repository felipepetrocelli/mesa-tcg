import { Dialog } from '../../shared/Dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SITE_URL } from '../../shared/brand'
import { CopyButton } from '../../shared/CopyButton'
import { Thumb } from '../summary/MatchSummary'
import { bestShot, myShots, type Moment } from '../summary/moments'
import { loadShots } from '../summary/shotStore'
import { GAMES } from '../../games'
import { drawStory, type Story } from './story'
import './share.css'

/** `moments`: fotos da partida que acabou de terminar; sem elas, usa as guardadas com o histórico. Mostra a imagem pronta e abre o menu de compartilhar do aparelho (ou baixa, onde ele não aceita imagem). */
export function ShareStory({ story, moments, onClose }: { story: Story; moments?: Moment[]; onClose: () => void }) {
  const [img, setImg] = useState<{ file: File; url: string } | null>(null)
  const [msg, setMsg] = useState('')
  const from = story.kind === 'win' ? story.shots : undefined
  /** Onde os meus golpes aparecem: na Vida do oponente ou nos meus prêmios. */
  const hits = story.kind === 'win' && (GAMES[story.game ?? 'onepiece'] ?? GAMES.onepiece).counters[0].win !== undefined ? 'me' : 'opp'
  const [saved, setSaved] = useState<Moment[] | null>(null)
  useEffect(() => {
    if (!from || moments) return
    let live = true
    void loadShots(from).then((x) => live && setSaved(x))
    return () => {
      live = false
    }
  }, [from, moments])
  /** null: ainda lendo as fotos guardadas. */
  const shots = useMemo(() => (from ? (moments ?? saved) && myShots(moments ?? saved ?? []) : []), [from, moments, saved])
  /** Momento escolhido; null = sem foto; undefined = o sugerido. */
  const [at, setAt] = useState<number | null>()
  const shot = at === null ? undefined : (shots?.find((m) => m.at === at) ?? bestShot(shots ?? [], hits))
  const photo = shot?.mine
  const ready = !!shots
  // Muitas fotos: a escolhida aparece sem precisar rolar.
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Sem devolver nada: em navegador novo a rolagem devolve uma promessa, e o React tentaria chamá-la ao fechar.
    strip.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shot])
  // A imagem fica pronta antes do toque: o iPhone só abre o menu logo depois dele.
  useEffect(() => {
    if (!ready) return
    let live = true
    let url = ''
    setImg(null)
    setMsg('')
    drawStory(story, photo)
      .then((b) => {
        if (!live) return
        url = URL.createObjectURL(b)
        setImg({ file: new File([b], `playmat-live-${story.kind === 'win' ? 'vitoria' : 'conquista'}.jpg`, { type: b.type }), url })
      })
      .catch((e: Error) => live && setMsg(e.message))
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [story, photo, ready])
  const canShare = !!img && !!navigator.canShare?.({ files: [img.file] })
  const share = async () => {
    if (!img) return
    try {
      await navigator.share({ files: [img.file] })
    } catch (e) {
      // Fechar o menu sem escolher nada não é erro.
      if ((e as Error).name !== 'AbortError') setMsg('Não deu para abrir o menu de compartilhar. Baixe a imagem e poste pela galeria.')
    }
  }
  return (
    <Dialog className={`share-story ${shots?.length ? 'with-shots' : ''}`} overlayClass="share-overlay" icon="image" title="Imagem para os stories" onClose={onClose}>
        <div className="share-prev">{img ? <img src={img.url} alt={`${story.title} ${story.text}. ${story.detail}`} /> : <span className="muted">{msg || 'Criando a imagem…'}</span>}</div>
        {!!shots?.length && (
          <div className="share-shots">
            <span className="small">Foto da sua mesa</span>
            <div className="sum-strip" ref={strip}>
              <button className={`sum-thumb share-none ${shot ? '' : 'on'}`} aria-pressed={!shot} onClick={() => setAt(null)}>
                Sem foto
              </button>
              {shots.map((m) => (
                <Thumb key={m.at} m={m} blob={m.mine} on={m === shot} text="Usar esta foto" onClick={() => setAt(m.at)} />
              ))}
            </div>
            <span className="muted small">A mesa e o nome do oponente nunca entram na imagem.</span>
          </div>
        )}
        {img && (
          <div className="row share-acts">
            {canShare && (
              <button className="primary" onClick={() => void share()}>
                Compartilhar
              </button>
            )}
            <a className={`share-dl ${canShare ? '' : 'primary'}`} href={img.url} download={img.file.name}>
              Baixar imagem
            </a>
          </div>
        )}
        {img && msg && <p className="error">{msg}</p>}
        <div className="share-link">
          <span className="muted small">Quer um link clicável? Use o adesivo “Link” do Instagram com o endereço do site.</span>
          <CopyButton text={SITE_URL} />
        </div>
    </Dialog>
  )
}
