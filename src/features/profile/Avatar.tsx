import { useState } from 'react'
import type { PublicAvatar } from '../../../shared/look'
import { BASE } from '../account/account'
import { useAvatar } from './look'
import { avatarArt } from './lookArt'
import './look.css'

const srcOf = (a: PublicAvatar) => (a.startsWith('foto:') ? `${BASE ?? ''}/api/photo?id=${encodeURIComponent(a.slice(5))}` : a.startsWith('data:image/jpeg') ? a : avatarArt(a))

/** Figura redonda do jogador; sem figura, a inicial do nome. */
export function Avatar({ name, avatar, size = 28 }: { name: string; avatar: PublicAvatar; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null)
  const src = srcOf(avatar)
  return (
    <span className="ava" style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true" translate="no">
      {src && broken !== src ? <img src={src} alt="" draggable={false} onError={() => setBroken(src)} /> : (name.trim()[0] ?? '?').toUpperCase()}
    </span>
  )
}

/** Figura de uma conta, buscada no servidor. */
export function UserAvatar({ user, size }: { user: string; size?: number }) {
  return <Avatar name={user} avatar={useAvatar(user)} size={size} />
}

/** Oponente: a figura vem com o app dele, mas foto só a que o servidor já aprovou para a conta dele. */
export function OppAvatar({ name, avatar, acc, size }: { name: string; avatar: PublicAvatar; acc?: string; size?: number }) {
  const saved = useAvatar(avatar === 'foto' ? acc : null)
  return <Avatar name={name} avatar={avatar === 'foto' ? saved : avatar} size={size} />
}
