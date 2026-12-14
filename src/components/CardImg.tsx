import { useMemo, useState } from 'react'
import { fallbackImgs } from '../lib/cards'

export function CardImg({ id, src, alt, className }: { id: string; src?: string; alt: string; className?: string }) {
  const urls = useMemo(() => [...new Set([src, ...fallbackImgs(id)].filter((u): u is string => !!u))], [id, src])
  const [n, setN] = useState(0)
  if (n >= urls.length) return <div className={`img-missing ${className ?? ''}`}>{alt}</div>
  return (
    <img
      className={className}
      src={urls[n]}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setN((k) => k + 1)}
    />
  )
}
