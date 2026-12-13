import { NavLink, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/AuthContext'
import Home from './pages/Home'
import Collection from './pages/Collection'
import Members from './pages/Members'
import SignIn from './pages/SignIn'
import RecordDetail from './pages/RecordDetail'
import RecordEditor from './pages/RecordEditor'
import Import from './pages/Import'
import Covers from './pages/Covers'
import StatusBanner from './components/StatusBanner'
import { Logo } from './components/Icon'

export default function App() {
  const { user, loading, signOut } = useAuth()

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">
          <Logo />
          Spindex
        </h1>
        {user && (
          <nav className="nav">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/collection">Collection</NavLink>
            <NavLink to="/members">Settings</NavLink>
            {!user.isAnonymous && (
              <button type="button" className="linklike nav-signout" onClick={() => void signOut()}>
                Sign out
              </button>
            )}
          </nav>
        )}
      </header>

      {user && <StatusBanner />}

      <main>
        {loading ? (
          <p className="muted">Loading…</p>
        ) : !user ? (
          <SignIn />
        ) : (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/members" element={<Members />} />
            <Route path="/import" element={<Import />} />
            <Route path="/covers" element={<Covers />} />
            <Route path="/record/new" element={<RecordEditor />} />
            <Route path="/record/:id" element={<RecordDetail />} />
            <Route path="/record/:id/edit" element={<RecordEditor />} />
          </Routes>
        )}
      </main>

      <footer>
        <small>
          This application uses Discogs&rsquo; API but is not affiliated with, sponsored or endorsed
          by Discogs. &lsquo;Discogs&rsquo; is a trademark of Zink Media, LLC.
        </small>
      </footer>
    </div>
  )
}
