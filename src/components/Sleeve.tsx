import { useState } from 'react'
import { sleeveArt } from '../lib/sleeveArt'

interface SleeveProps {
  artist: string
  title: string
  coverUrl?: string | null
  /** Show the vinyl disc behind the sleeve (slides out on hover/focus). */
  disc?: boolean
  size?: 'sm' | 'md' | 'lg'
  /** Disc label colour — the owner's member colour ties the record to its owner. */
  labelColor?: string
  /** ADR-045: a CD shows a silver disc and a jewel-case edge instead of vinyl. */
  format?: 'vinyl' | 'cd' | 'cassette'
}

/**
 * A record sleeve. Uses the cover when there is one; otherwise generated art
 * typeset with the artist and title, so a manual-entry collection still looks
 * like a shelf of records rather than a list of grey boxes.
 */
export default function Sleeve({
  artist,
  title,
  coverUrl,
  disc = false,
  size = 'md',
  labelColor,
  format = 'vinyl',
}: SleeveProps) {
  const [coverFailed, setCoverFailed] = useState(false)
  const art = sleeveArt(artist, title)
  const showCover = Boolean(coverUrl) && !coverFailed

  const style = {
    '--hue-a': art.hueA,
    '--hue-b': art.hueB,
    '--angle': `${art.angle}deg`,
    '--label': labelColor ?? `hsl(${art.hueB} 70% 55%)`,
  } as React.CSSProperties

  return (
    <div
      className={`sleeve-wrap sleeve-${size}${disc ? ' has-disc' : ''}${format === 'cd' ? ' is-cd' : ''}`}
      style={style}
    >
      {disc && <div className="disc" aria-hidden="true" />}
      <div className={`sleeve pattern-${art.pattern}`}>
        {showCover ? (
          <img
            src={coverUrl!}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          size !== 'sm' && (
            <div className="sleeve-type" aria-hidden="true">
              <span className="sleeve-artist">{artist || 'Artist'}</span>
              <span className="sleeve-title">{title || 'Title'}</span>
            </div>
          )
        )}
      </div>
    </div>
  )
}
