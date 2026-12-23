import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers/latin-400.css'
import './shared/dialog.css'
import './index.css'
import { startLang } from './i18n'
import App from './App.tsx'
import { LiveView } from './app/lazy'
import { isLiveUrl } from './features/live/options'
import { GoalsToast } from './features/goals/Goals'
import { enableMouseDrag } from './shared/mouseDrag'
import { enableLongPress } from './shared/longPress'
import { isIOS, registerPwa } from './features/account/pwa'
import { CrashGuard } from './features/account/CrashGuard'
import { watchErrors } from './features/account/errorReport'

watchErrors()
enableMouseDrag()
if (isIOS()) enableLongPress()
registerPwa()
/** A tela de transmissão não é o app: não pede câmera, não abre janelas e não mexe em nada da pessoa. */
const live = isLiveUrl()

void startLang().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <CrashGuard>
        {live ? <LiveView /> : <App />}
      </CrashGuard>
      {!live && (
        <CrashGuard quiet>
          <GoalsToast />
        </CrashGuard>
      )}
    </StrictMode>,
  ),
)
