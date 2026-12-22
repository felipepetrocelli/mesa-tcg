import { useEffect, useState } from 'react'
import { SITE_URL } from '../../shared/brand'
import { CopyButton } from '../../shared/CopyButton'
import { drawStory, type Story } from './story'
import './share.css'

/** Mostra a imagem pronta e abre o menu de compartilhar do aparelho (ou baixa, onde ele não aceita imagem). */
export function ShareStory({ story, onClose }: { story: Story; onClose: () => void }) {
  const [img, setImg] = useState<{ file: File; url: string } | null>(null)
  const [msg, setMsg] = useState('')
  // A imagem fica pronta antes do toque: o iPhone só abre o menu logo depois dele.
  useEffect(() => {
    let live = true
    let url = ''
    drawStory(story)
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
  }, [story])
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
    <div className="overlay share-overlay" onClick={onClose}>
      <div className="dialog share-story" role="dialog" aria-label="Imagem para os stories" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <strong>📸 Imagem para os stories</strong>
          <button onClick={onClose}>Fechar</button>
        </div>
        <div className="share-prev">{img ? <img src={img.url} alt={`${story.title} ${story.text}. ${story.detail}`} /> : <span className="muted">{msg || 'Criando a imagem…'}</span>}</div>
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
      </div>
    </div>
  )
}
