import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers/latin-400.css'
import './index.css'
import App from './App.tsx'
import { GoalsToast } from './features/goals/Goals'
import { enableMouseDrag } from './shared/mouseDrag'
import { enableLongPress } from './shared/longPress'
import { isIOS, registerPwa } from './features/account/pwa'

enableMouseDrag()
if (isIOS()) enableLongPress()
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <GoalsToast />
  </StrictMode>,
)
