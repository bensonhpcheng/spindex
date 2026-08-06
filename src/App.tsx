import { Link, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Collection from './pages/Collection'

export default function App() {
  return (
    <div className="app">
      <header>
        <h1>Spindex</h1>
        <nav>
          <Link to="/">Home</Link> <Link to="/collection">Collection</Link>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/collection" element={<Collection />} />
        </Routes>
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
