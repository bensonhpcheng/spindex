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
  collectionStats,
  filterByFormat,
  filterRecords,
  sortRecords,
} from '../lib/records'
import type { FormatFilter } from '../lib/records'
import type { CollectionRecord, SortKey } from '../lib/records'
import type { Member } from '../lib/types'
import Sleeve from '../components/Sleeve'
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
  const setQuery = (q: string) => setParams(q ? { q } : {}, { replace: true })

  const visible = useMemo(
    () => sortRecords(filterRecords(filterByFormat(records, format), query), sort),
    [records, query, sort, format],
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
      <StatsBar records={records} memberById={memberById} />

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

        <Link to="/import" className="btn btn-ghost toolbar-import">
          Import
        </Link>
        <Link to="/record/new" className="btn btn-primary toolbar-add">
          <Icon name="plus" /> <span>Add record</span>
        </Link>
      </div>

      {missingCovers > 0 && !query && (
        <Link to="/covers" className="covers-nudge">
          <span>
            <strong>{missingCovers}</strong> {missingCovers === 1 ? 'record has' : 'records have'}{' '}
            no cover yet
          </span>
          <span className="covers-nudge-cta">Find covers →</span>
        </Link>
      )}

      {query && (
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

function StatsBar({
  records,
  memberById,
}: {
  records: CollectionRecord[]
  memberById: Map<string, Member>
}) {
  const stats = collectionStats(records)
  const span =
    stats.earliestYear && stats.latestYear && stats.earliestYear !== stats.latestYear
      ? `${stats.earliestYear}–${stats.latestYear}`
      : (stats.earliestYear ?? '—')

  return (
    <div className="stats">
      <div className="stat">
        <span className="stat-value">{stats.total}</span>
        <span className="stat-label">{stats.total === 1 ? 'record' : 'records'}</span>
      </div>
      {stats.byFormat.length > 1 &&
        stats.byFormat.map(({ format, count }) => (
          <div className="stat" key={format}>
            <span className="stat-value">{count}</span>
            <span className="stat-label">{FORMAT_LABELS[format]}</span>
          </div>
        ))}
      <div className="stat">
        <span className="stat-value">{stats.artists}</span>
        <span className="stat-label">{stats.artists === 1 ? 'artist' : 'artists'}</span>
      </div>
      <div className="stat">
        <span className="stat-value">{span}</span>
        <span className="stat-label">span</span>
      </div>
      {stats.topDecade !== null && (
        <div className="stat">
          <span className="stat-value">{`’${String(stats.topDecade).slice(2)}s`}</span>
          <span className="stat-label">top decade</span>
        </div>
      )}

      {memberById.size > 1 && (
        <div className="stat stat-wide">
          <div className="share-bar" role="img" aria-label="Records per member">
            {stats.byMember.map(({ memberId, count }) => (
              <span
                key={memberId}
                style={{
                  flexGrow: count,
                  background: memberById.get(memberId)?.color ?? 'var(--muted)',
                }}
                title={`${memberById.get(memberId)?.name ?? 'Unknown'}: ${count}`}
              />
            ))}
          </div>
          <span className="stat-label share-legend">
            {stats.byMember.map(({ memberId, count }) => (
              <span key={memberId}>
                {memberById.get(memberId)?.name ?? 'Unknown'} {count}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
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
