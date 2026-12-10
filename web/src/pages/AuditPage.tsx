import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiUrl } from '../api'
import type { AuditEntry } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

function auditTargetLink(type: string, id: string) {
  if (!id) return <span className="muted">{type || '—'}</span>
  if (type === 'vps') return <Link to={`/vps/${id}`}>{type} {id}</Link>
  if (type === 'task') return <Link to={`/tasks/${id}`}>{type} {id.slice(0, 8)}</Link>
  if (type === 'script') return <Link to={`/scripts/${id}`}>{type} {id}</Link>
  if (type === 'website') return <Link to={`/websites?highlight=${id}`}>{type} {id}</Link>
  if (type === 'provider') return <Link to="/providers">{type} {id}</Link>
  return <span className="muted">{type} {id}</span>
}

export function AuditPage() {
  const initialQ = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('q') || '' : ''
  const initialResult = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('result') || '' : ''
  const [action, setAction] = useState('')
  const [actor, setActor] = useState('')
  const [risk, setRisk] = useState('')
  const [result, setResult] = useState(initialResult)
  const [q, setQ] = useState(initialQ)
  const [extra, setExtra] = useState<{ key: string; rows: AuditEntry[]; hasMore: boolean }>({
    key: '', rows: [], hasMore: true,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const pageSize = 100
  const qs = new URLSearchParams()
  if (action) qs.set('action', action)
  if (actor) qs.set('actor', actor)
  if (risk) qs.set('risk', risk)
  if (result) qs.set('result', result)
  if (q) qs.set('q', q)
  const filterKey = qs.toString()
  const actions = useQuery({
    queryKey: ['audit-actions'],
    queryFn: () => api<string[]>('/api/audit/actions'),
  })
  const list = useQuery({
    queryKey: ['audit', action, actor, risk, result, q],
    queryFn: () => api<AuditEntry[]>(`/api/audit?${filterKey}&limit=${pageSize}&offset=0`),
  })
  const baseRows = list.data ?? []
  const extraRows = extra.key === filterKey ? extra.rows : []
  const rows = [...baseRows, ...extraRows]
  const offset = rows.length
  const hasMore = extra.key === filterKey ? extra.hasMore : baseRows.length >= pageSize
  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const more = await api<AuditEntry[]>(`/api/audit?${filterKey}&limit=${pageSize}&offset=${offset}`)
      setExtra({
        key: filterKey,
        rows: [...extraRows, ...more],
        hasMore: more.length >= pageSize,
      })
    } finally { setLoadingMore(false) }
  }
  const [chain, setChain] = useState<{ ok: boolean; text: string } | null>(null)
  const auditRiskBadge = (r?: string) => (r === 'high' || r === 'critical' ? 'err' : r === 'medium' ? 'warn' : '')
  const auditResultBadge = (r?: string) => {
    if (!r) return ''
    if (/ok|success|pass/i.test(r)) return 'ok'
    if (/fail|error|deny|reject/i.test(r)) return 'err'
    return 'warn'
  }
  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('audit')}</h2>
        <select className="field" style={{ width: 200 }} value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">{t('allActions')}</option>
          {(actions.data ?? []).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input className="field" style={{ width: 120 }} placeholder={t('actor')} value={actor} onChange={(e) => setActor(e.target.value)} />
        <select className="field" style={{ width: 120 }} value={risk} onChange={(e) => setRisk(e.target.value)}>
          <option value="">{t('allRisk')}</option>
          <option value="low">low</option>
          <option value="medium">medium</option>
          <option value="high">high</option>
          <option value="critical">critical</option>
        </select>
        <select className="field" style={{ width: 120 }} value={result} onChange={(e) => {
          const v = e.target.value
          setResult(v)
          const sp = new URLSearchParams(window.location.search)
          if (v) sp.set('result', v); else sp.delete('result')
          const qstr = sp.toString()
          window.history.replaceState(null, '', apiUrl(qstr ? `/audit?${qstr}` : '/audit'))
        }}>
          <option value="">{t('allResults')}</option>
          <option value="success">{t('resultOK')}</option>
          <option value="failed">{t('resultFail')}</option>
        </select>
        <input className="field" style={{ width: 160 }} placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn secondary" onClick={async () => {
          try {
            const r = await api<{ ok: boolean }>('/api/audit/verify')
            setChain({ ok: r.ok, text: r.ok ? t('chainIntact') : t('chainMismatch') })
          } catch (ex) { setChain({ ok: false, text: (ex as Error).message }) }
        }}>{t('verifyChain')}</button>
        <button className="btn secondary" onClick={async () => {
          const res = await fetch(apiUrl(`/api/audit/export?${qs.toString()}`), { credentials: 'include' })
          if (!res.ok) { setChain({ ok: false, text: t('exportFailed') }); return }
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = 'vpshub-audit.csv'
          a.click()
          URL.revokeObjectURL(url)
        }}>{t('export')} CSV</button>
      </div>
      {chain && (
        <p className="mb-2 text-sm">
          <span className={`badge ${chain.ok ? 'ok' : 'err'}`}>{chain.text}</span>
        </p>
      )}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>{t('when')}</th><th>{t('actor')}</th><th>IP</th><th>{t('action')}</th><th>{t('target')}</th><th>{t('task')}</th><th>{t('risk')}</th><th>{t('result')}</th><th>{t('detail')}</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="muted text-xs">{new Date(e.created_at).toLocaleString()}</td>
                <td>{e.actor}</td>
                <td className="muted text-xs">{e.ip || '—'}</td>
                <td className="text-sm">{e.action}</td>
                <td>{auditTargetLink(e.target_type, e.target_id)}</td>
                <td>{e.task_id ? <Link to={`/tasks/${e.task_id}`}><code>{e.task_id.slice(0, 8)}</code></Link> : '—'}</td>
                <td><span className={`badge ${auditRiskBadge(e.risk_level)}`}>{e.risk_level || '—'}</span></td>
                <td>
                  <span className={`badge ${auditResultBadge(e.result)}`}>{e.result || '—'}</span>
                  {e.failure_reason ? <span className="error text-xs block mt-0.5">{e.failure_reason}</span> : null}
                </td>
                <td className="muted text-xs max-w-xs truncate" title={e.detail}>{e.detail || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {hasMore && (
          <button className="btn secondary mt-3" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? t('loading') : t('loadMore')}
          </button>
        )}
      </div>
    </Shell>
  )
}
export default AuditPage
