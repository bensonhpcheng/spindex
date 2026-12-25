import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import Sleeve from './Sleeve'
import Icon from './Icon'

/** ADR-021: the first-run prompt asks for three records before anything else. */
export default function EmptyShelf() {
  const { user } = useAuth()
  return (
    <section className="empty">
      <div className="empty-stack" aria-hidden="true">
        <Sleeve artist="Your" title="first record" disc size="md" />
        <Sleeve artist="Your" title="second record" size="md" />
        <Sleeve artist="Your" title="third record" size="md" />
      </div>
      <h2>Start with three records</h2>
      <p>
        Pull three off the shelf — the ones you&rsquo;d grab in a fire. Once they&rsquo;re in,
        Spindex can tell you what you own anywhere, even with one bar of signal.
      </p>
      <Link to="/add" className="btn btn-primary btn-lg">
        <Icon name="plus" /> Add your first record
      </Link>
      {user?.isAnonymous && (
        <p className="empty-alt">
          Already use Spindex on another device? <Link to="/members">Sync with Google</Link>
        </p>
      )}
      <p className="empty-alt">
        Already keep a list? <Link to="/import">Import your Google Sheet</Link>
      </p>
      <p className="empty-alt">
        Have your Spotify data? <Link to="/buy">Get buying suggestions</Link>
      </p>
    </section>
  )
}
