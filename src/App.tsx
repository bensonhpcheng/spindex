import { Link, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/AuthContext'
import Home from './pages/Home'
import Collection from './pages/Collection'
import Members from './pages/Members'
import SignIn from './pages/SignIn'

export default function App() {
  const { user, loading, signOut } = useAuth()

  return (
    <div className="app">
      <header>
        <h1>Spindex</h1>
        {user && (
          <nav>
            <Link to="/">Home</Link> <Link to="/collection">Collection</Link>{' '}
            <Link to="/members">Members</Link>{' '}
            <button type="button" className="linklike" onClick={() => void signOut()}>
              Sign out
            </button>
          </nav>
        )}
      </header>

      <main>
        {loading ? (
          <p>Loading…</p>
        ) : !user ? (
          <SignIn />
        ) : (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/collection" element={<Collection />} />
            <Route path="/members" element={<Members />} />
          </Routes>
        )}
      </main>

      <footer>
        <small>
          This application uses Discogs&rsquo; API but is not affiliated with, sponsored or
          endorsed by Discogs. &lsquo;Discogs&rsquo; is a trademark of Zink Media, LLC.
        </small>
      </footer>
    </div>
  )
}
