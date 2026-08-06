import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Hash router: routes survive refresh on GitHub Pages with zero SPA-fallback config (T-01A) */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
