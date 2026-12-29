import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import {
  EDITION_LABELS,
  albumYear,
  FORMAT_LABELS,
  SORT_KEYS,
  SORT_LABELS,
  filterByFormat,
  sortRecords,
} from '../lib/records'
import { decadeLabel, filterShelf, readFilter, shelfCounts, writeFilter } from '../lib/shelf'
import type { ShelfFilter } from '../lib/shelf'
import type { FormatFilter } from '../lib/records'
import type { CollectionRecord, Edition, SortKey } from '../lib/records'
import type { Member } from '../lib/types'
import Sleeve from '../components/Sleeve'
import { filterRecords } from '../lib/search'
import Icon from '../components/Icon'
import EmptyShelf from '../components/EmptyShelf'

type View = 'grid' | 'list'

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const value = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  return allowed.includes(value as T) ? (value as T) : fallback
}

/** Short shelf tags; standard copies carry none. */
const EDITION_TAGS: Partial<Record<string, string>> = {
  live: 'LIVE',
  exclusive: 'EXCL',
  limited: 'LTD',
}

export default function Collection() {
  const { accountId } = useAuth()
  const { records, loading, error } = useRecords()
  const { members } = useMembers(accountId)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [format, setFormatState] = useState<FormatFilter>(() =>
    stored('spindex.format', ['all', 'vinyl', 'cd'] as const, 'all'),
  )
  const setFormat = (f: FormatFilter) => {
    setFormatState(f)
    localStorage.setItem('spindex.format', f)
  }

  const [sort, setSortState] = useState<SortKey>(() => stored('spindex.sort', SORT_KEYS, 'added'))
  const [view, setViewState] = useState<View>(() =>
    stored('spindex.view', ['grid', 'list'] as const, 'grid'),
  )
  const setSort = (s: SortKey) => {
    setSortState(s)
    localStorage.setItem('spindex.sort', s)
  }
  const setView = (v: View) => {
    setViewState(v)
    localStorage.setItem('spindex.view', v)
  }
  const setQuery = (q: string) => {
    const next = new URLSearchParams(params)
    if (q) next.set('q', q)
    else next.delete('q')
    setParams(next, { replace: true })
  }
  const filter = useMemo(() => readFilter(params), [params])
  const active = Object.keys(filter).length
  const [open, setOpen] = useState(false)
  const setFilter = (f: ShelfFilter) => setParams(writeFilter(params, f), { replace: true })
  const counts = useMemo(() => shelfCounts(records), [records])

  const visible = useMemo(
    () =>
      sortRecords(filterShelf(filterRecords(filterByFormat(records, format), query), filter), sort),
    [records, query, sort, format, filter],
  )
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  // ADR-039: owner chips only mean something once there is more than one member.
  const ownerOf = (r: CollectionRecord) =>
    members.length > 1 ? memberById.get(r.ownerMemberId) : undefined

  if (loading) return <ShelfSkeleton />
  if (error) return <p className="error">{error}</p>
  if (records.length === 0) return <EmptyShelf />
  const missingCovers = records.filter((r) => !r.coverUrl).length

  return (
    <section className="collection">
      <div className="shelf-summary">
        <h2>
          {records.length} {records.length === 1 ? 'record' : 'records'}
        </h2>
        <Link to="/stats">See stats →</Link>
      </div>

      <div className="toolbar" role="search">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search artist or title"
            aria-label="Search your collection"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        {new Set(records.map((r) => r.format)).size > 1 && (
          <div className="segmented" role="group" aria-label="Format">
            {(['all', 'vinyl', 'cd'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
              >
                {f === 'all' ? 'All' : FORMAT_LABELS[f]}
              </button>
            ))}
          </div>
        )}

        <label className="select">
          <span className="visually-hidden">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            {SORT_KEYS.map((k) => (
              <option key={k} value={k}>
                {SORT_LABELS[k]}
              </option>
            ))}
          </select>
        </label>

        <div className="segmented" role="group" aria-label="View">
          <button
            type="button"
            aria-pressed={view === 'grid'}
            aria-label="Grid view"
            onClick={() => setView('grid')}
          >
            <Icon name="grid" />
          </button>
          <button
            type="button"
            aria-pressed={view === 'list'}
            aria-label="List view"
            onClick={() => setView('list')}
          >
            <Icon name="list" />
          </button>
        </div>

        <button
          type="button"
          className="btn"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name="filter" /> Filter{active > 0 ? ` · ${active}` : ''}
        </button>
      </div>

      {open && (
        <div className="filters">
          {members.length > 1 && (
            <Choose
              label="Owner"
              value={filter.owner}
              options={members.map((m) => [m.id, m.name])}
              onChange={(owner) => setFilter({ ...filter, owner })}
            />
          )}
          <Choose
            label="Decade"
            value={filter.decade?.toString()}
            options={counts.decades
              .filter((d) => d.count > 0)
              .map((d) => [String(d.key), `${d.label} (${d.count})`])}
            onChange={(d) => setFilter({ ...filter, decade: d ? Number(d) : undefined })}
          />
          {counts.genres.length > 0 && (
            <Choose
              label="Genre"
              value={filter.genre}
              options={counts.genres.map((g) => [g.key, `${g.label} (${g.count})`])}
              onChange={(genre) => setFilter({ ...filter, genre })}
            />
          )}
          <Choose
            label="Edition"
            value={filter.edition}
            options={counts.editions.map((e) => [e.key, `${e.label} (${e.count})`])}
            onChange={(e) => setFilter({ ...filter, edition: e as Edition | undefined })}
          />
          {(counts.colored > 0 || filter.colored) && (
            <label className="check">
              <input
                type="checkbox"
                checked={filter.colored ?? false}
                onChange={(e) => setFilter({ ...filter, colored: e.target.checked })}
              />
              Colored vinyl only
            </label>
          )}
        </div>
      )}

      {active > 0 && (
        <p className="result-count" aria-live="polite">
          {visible.length} of {records.length}:{' '}
          {[
            filter.owner && (memberById.get(filter.owner)?.name ?? 'Unknown owner'),
            filter.decade !== undefined && decadeLabel(filter.decade),
            filter.genre,
            filter.edition && EDITION_LABELS[filter.edition],
            filter.colored && 'Colored',
            format !== 'all' && FORMAT_LABELS[format],
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          <button
            type="button"
            className="linklike"
            onClick={() => {
              setFilter({})
              setFormat('all')
            }}
          >
            Clear filters
          </button>
        </p>
      )}

      {missingCovers > 0 && !query && !active && (
        <Link to="/covers" className="covers-nudge">
          <span>
            <strong>{missingCovers}</strong> {missingCovers === 1 ? 'record has' : 'records have'}{' '}
            no cover yet
          </span>
          <span className="covers-nudge-cta">Find covers →</span>
        </Link>
      )}

      {query && !active && (
        <p className="result-count" aria-live="polite">
          {visible.length === 0
            ? `Nothing matches “${query}”. You don’t own it — yet.`
            : `${visible.length} of ${records.length} match “${query}”`}
        </p>
      )}

      {view === 'grid' ? (
        <ul className="shelf-grid">
          {visible.map((r) => (
            <GridItem key={r.id} record={r} owner={ownerOf(r)} />
          ))}
        </ul>
      ) : (
        <ul className="shelf-list">
          {visible.map((r) => (
            <ListItem key={r.id} record={r} owner={ownerOf(r)} />
          ))}
        </ul>
      )}
    </section>
  )
}

function GridItem({ record, owner }: { record: CollectionRecord; owner?: Member }) {
  return (
    <li className="shelf-item">
      <Link to={`/record/${record.id}`} className="shelf-link">
        <Sleeve
          artist={record.artist}
          title={record.title}
          coverUrl={record.coverUrl}
          disc
          labelColor={owner?.color}
          format={record.format}
        />
        <span className="shelf-title">{record.title}</span>
        <span className="shelf-meta">
          {owner && (
            <span
              className="chip chip-sm"
              style={{ background: owner.color }}
              title={owner.name}
              aria-label={`Owned by ${owner.name}`}
            />
          )}
          <span className="shelf-artist">{record.artist}</span>
          {record.format === 'cd' && <span className="format-tag">CD</span>}
          {record.edition && EDITION_TAGS[record.edition] && (
            <span className="format-tag" title={EDITION_LABELS[record.edition]}>
              {EDITION_TAGS[record.edition]}
            </span>
          )}
          {albumYear(record) && <span className="shelf-year">{albumYear(record)}</span>}
        </span>
      </Link>
    </li>
  )
}

function ListItem({ record, owner }: { record: CollectionRecord; owner?: Member }) {
  return (
    <li>
      <Link to={`/record/${record.id}`} className="list-row">
        <Sleeve artist={record.artist} title={record.title} coverUrl={record.coverUrl} size="sm" />
        <span className="list-main">
          <span className="list-title">{record.title}</span>
          <span className="list-artist">{record.artist}</span>
        </span>
        {record.format === 'cd' && <span className="format-tag">CD</span>}
        <span className="list-year">{albumYear(record) ?? '—'}</span>
        {owner && (
          <span className="owner-tag">
            <span className="chip chip-sm" style={{ background: owner.color }} aria-hidden="true" />
            {owner.name}
          </span>
        )}
      </Link>
    </li>
  )
}

function Choose({
  label,
  value = '',
  options,
  onChange,
}: {
  label: string
  value?: string
  options: [string, string][]
  onChange: (value: string | undefined) => void
}) {
  return (
    <label className="choose">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Any</option>
        {/* A filter from an old link that no longer matches anything still shows. */}
        {value && !options.some(([v]) => v === value) && <option value={value}>{value}</option>}
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

function ShelfSkeleton() {
  return (
    <ul className="shelf-grid" aria-busy="true" aria-label="Loading your collection">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="shelf-item">
          <div className="skeleton" />
        </li>
      ))}
    </ul>
  )
}
