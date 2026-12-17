import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/bangers/latin-400.css'
import './index.css'
import App from './App.tsx'
import { enableTouchDrag } from './lib/touch'
import { enableMouseDrag } from './lib/mouseDrag'
import { registerPwa } from './lib/pwa'

enableTouchDrag()
enableMouseDrag()
registerPwa()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
