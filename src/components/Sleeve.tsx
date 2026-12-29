import { useEffect, useState } from 'react'
import { useLookedUpCover } from '../lib/coverLookup'
import { hasRealCover } from '../lib/records'
import { sleeveArt } from '../lib/sleeveArt'

interface SleeveProps {
  artist: string
  title: string
  coverUrl?: string | null
  /** Find a real cover online when none is given (for albums not on the shelf). */
  lookup?: boolean
  /** Show the vinyl disc behind the sleeve (slides out on hover/focus). */
  disc?: boolean
  /** Read the cover out. Only where it is the subject: beside its own title it's an echo. */
  describe?: boolean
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
  describe = false,
  size = 'md',
  labelColor,
  format = 'vinyl',
  lookup = false,
}: SleeveProps) {
  const [coverFailed, setCoverFailed] = useState(false)
  const art = sleeveArt(artist, title)
  // ADR-050: Buy next suggestions look their cover up; shelf records already store theirs.
  const looked = useLookedUpCover(artist, title, Boolean(lookup) && !coverUrl)
  const src = hasRealCover(coverUrl) ? coverUrl : coverUrl ? null : looked
  useEffect(() => setCoverFailed(false), [src])
  const showCover = Boolean(src) && !coverFailed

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
            src={src!}
            alt={describe ? `Cover of ${title} by ${artist}` : ''}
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
