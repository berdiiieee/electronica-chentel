import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { applyFontSize } from './lib/preferences'

// Aplica el tamaño de letra guardado en esta PC antes de dibujar la app
applyFontSize()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
