import { Component, type ReactNode } from 'react'
import { isOldChunk } from '../../../shared/errors'
import { BASE } from './account'
import { sendError } from './errorReport'

const asError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))

/** Se uma tela travar, avisa o admin sozinho e mostra como voltar, em vez de deixar a página em branco. `quiet`: some sem ocupar a tela. */
export class CrashGuard extends Component<{ children: ReactNode; quiet?: boolean }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(e: unknown) {
    return { error: asError(e) }
  }
  componentDidCatch(e: unknown) {
    sendError(asError(e), !this.props.quiet)
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return this.props.quiet ? null : <CrashScreen old={isOldChunk(error)} />
  }
}

function CrashScreen({ old }: { old: boolean }) {
  return (
    <main className="crash" role="alert">
      <h1>{old ? 'Não deu para abrir esta tela' : 'O app travou'}</h1>
      {old ? (
        <p>Saiu uma versão nova ou a internet falhou. Recarregue para continuar.</p>
      ) : (
        <p>{BASE === null ? 'Desculpe por isso.' : 'Desculpe por isso. O app avisa o erro sozinho para quem cuida dele, você não precisa fazer nada.'}</p>
      )}
      <p className="muted">Se você estava numa partida online, dá para voltar a ela depois de recarregar.</p>
      <div className="crash-btns">
        <button className="primary" onClick={() => location.reload()}>Recarregar</button>
        <button onClick={() => location.assign(location.pathname)}>Ir para o início</button>
      </div>
    </main>
  )
}
