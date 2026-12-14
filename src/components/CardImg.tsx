import { useState } from 'react'
import { fallbackImg } from '../lib/cards'

export function CardImg({ id, src, alt, className }: { id: string; src: string; alt: string; className?: string }) {
  const [url, setUrl] = useState(src)
  return (
    <img
      className={className}
      src={url}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => url !== fallbackImg(id) && setUrl(fallbackImg(id))}
    />
  )
}
