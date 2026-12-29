import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import { useMembers } from '../lib/useMembers'
import { useRecords } from '../lib/recordsStore'
import { useWants } from '../lib/wantsStore'
import { useEnsureAccount } from '../lib/accountBootstrap'
import Icon from '../components/Icon'
import OwnCheck from '../components/OwnCheck'
import Wantlist from '../components/Wantlist'

/** ADR-057: one screen for the shop: big type, scan, prices, wantlist. Nothing else. */
export default function Store() {
  const { accountId } = useAuth()
  const { records, loading } = useRecords()
  const { members } = useMembers(accountId)
  const { wants, loading: wantsLoading, error: wantsError } = useWants(accountId)
  useEnsureAccount()

  useEffect(() => {
    document.body.classList.add('store')
    return () => document.body.classList.remove('store')
  }, [])

  if (!accountId || loading) return null
  return (
    <section className="store-page">
      <div className="store-head">
        <h2>Store mode</h2>
        <Link to="/" className="btn btn-sm">
          <Icon name="close" size={15} /> Exit
        </Link>
      </div>
      <OwnCheck
        records={records}
        members={members}
        wants={wants}
        placeholder="Artist, title or number"
        prices
      />
      <h3>Wantlist{wants.length > 0 && ` · ${wants.length}`}</h3>
      {wantsError && (
        <p className="error" role="alert">
          {wantsError}
        </p>
      )}
      {!wantsLoading && !(wantsError && wants.length === 0) && (
        <Wantlist accountId={accountId} wants={wants} records={records} members={members} />
      )}
    </section>
  )
}
