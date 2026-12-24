import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './lib/AuthContext'
import { RecordsProvider } from './lib/recordsStore'
import './index.css'
import { startUpdates } from './lib/pwa'

startUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Hash router: routes survive refresh on GitHub Pages with zero SPA-fallback config (T-01A) */}
    <HashRouter>
      <AuthProvider>
        <RecordsProvider>
          <App />
        </RecordsProvider>
      </AuthProvider>
    </HashRouter>
  </StrictMode>,
)
