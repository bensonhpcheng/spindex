import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './lib/AuthContext'
import { RecordsProvider } from './lib/recordsStore'
import './index.css'
import { startUpdates } from './lib/pwa'
import { readGoogleReturn, watchForGoogleReturn } from './lib/googleRedirect'
import { openStation } from './lib/station'
import { finishSpotifyLogin } from './lib/spotifyApi'

startUpdates()
// Spotify sends people back to this address with a one-time code: use it before drawing.
void finishSpotifyLogin()
readGoogleReturn()
watchForGoogleReturn()

openStation()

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
