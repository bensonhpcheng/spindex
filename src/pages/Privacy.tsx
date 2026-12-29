import { Link } from 'react-router-dom'

/** ADR-068: what is kept, where, and who can see it. Keep it true when a service is added. */
export default function Privacy() {
  return (
    <section className="privacy">
      <h2>Your privacy</h2>
      <p>Spindex is a free hobby project. No ads, no visitor statistics, and nothing is sold.</p>

      <h3>What Spindex keeps</h3>
      <ul>
        <li>
          <strong>Your shelf:</strong> records, notes, photos you add, wantlist, owner labels and
          turntable plays.
        </li>
        <li>
          <strong>If you sign in with Google:</strong> your name, email address and profile picture
          link. Never your password.
        </li>
        <li>
          <strong>If you add your Spotify file:</strong> it is read on your device and never
          uploaded. Only totals per album and artist, and your saved albums, are kept.
        </li>
        <li>
          <strong>If you connect Discogs:</strong> signed in with Google, the token is kept in a
          part of the database only your login can open, so your other devices can use it. Otherwise
          it stays in this browser.
        </li>
        <li>
          <strong>If you connect Spotify:</strong> that login stays in this browser. Only the app ID
          you set it up with, which isn&rsquo;t secret, is kept for your other devices.
        </li>
      </ul>

      <h3>Who can see it</h3>
      <ul>
        <li>You, and anyone you invite to share your shelf.</li>
        <li>
          It is stored with Google Firebase. The person who runs Spindex can technically see what is
          in the database.
        </li>
        <li>
          Google reCAPTCHA checks that you&rsquo;re a person and not a script. For that, Google
          receives details about your browser and how you use the page.
        </li>
        <li>
          To find covers, tracks and prices, your browser sends artist and album names or barcodes
          to Apple, MusicBrainz, the Cover Art Archive and, if connected, Discogs. Like any website,
          they see your internet address. They are not told who you are.
        </li>
      </ul>

      <h3>Your choices</h3>
      <ul>
        <li>
          <strong>Take it with you:</strong> Settings → Download my records.
        </li>
        <li>
          <strong>Delete it:</strong> Settings → Delete my account removes your shelf, everything in
          it and your login. It can&rsquo;t be undone.
        </li>
      </ul>

      <h3>This is a beta</h3>
      <p>
        Things may break or change. Download a copy of your records now and then. Questions or
        problems:{' '}
        <a
          href="https://github.com/bensonhpcheng/spindex/issues"
          target="_blank"
          rel="noopener noreferrer"
        >
          write here
        </a>
        . That page is public, so leave out anything private.
      </p>
      <Link to="/" className="btn">
        Back to Spindex
      </Link>
    </section>
  )
}
