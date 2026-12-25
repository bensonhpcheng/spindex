import { Link } from 'react-router-dom'

export interface Bar {
  key: string | number
  label: string
  count: number
  /** Where tapping the bar goes: the shelf, filtered to these records. */
  to?: string
}

/** Counts as one-color bars with the number on each row, so nothing depends on color. */
export default function Bars({ title, bars, note }: { title: string; bars: Bar[]; note?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.count))
  return (
    <section className="bars">
      <h3>{title}</h3>
      <ul>
        {bars.map((b) => {
          const row = (
            <>
              <span className="bar-label">{b.label}</span>
              <span className="bar-track" aria-hidden="true">
                <span className="bar-fill" style={{ width: `${(b.count / max) * 100}%` }} />
              </span>
              <span className="bar-count">{b.count}</span>
            </>
          )
          return (
            <li key={b.key}>
              {b.to && b.count > 0 ? (
                <Link to={b.to} title={`Show ${b.label} on the shelf`}>
                  {row}
                </Link>
              ) : (
                <span className="bar-row">{row}</span>
              )}
            </li>
          )
        })}
      </ul>
      {note && <p className="muted small">{note}</p>}
    </section>
  )
}
