import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers/latin-400.css'
import './index.css'
import App from './App.tsx'
import { enableMouseDrag } from './shared/mouseDrag'
import { registerPwa } from './features/account/pwa'

enableMouseDrag()
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
