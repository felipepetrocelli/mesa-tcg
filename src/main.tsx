import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers/latin-400.css'
import './shared/dialog.css'
import './index.css'
import { startLang } from './i18n'
import App from './App.tsx'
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

void startLang().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <CrashGuard>
        <App />
      </CrashGuard>
      <CrashGuard quiet>
        <GoalsToast />
      </CrashGuard>
    </StrictMode>,
  ),
)
