import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

export function DashboardPage() {
  const [days, setDays] = useState(30)
  const [kindFilter, setKindFilter] = useState<'all' | 'vps' | 'website'>('all')
  const dash = useQuery({
    queryKey: ['dashboard', days],
    queryFn: () => api<{
      stats: {
        total_vps: number; online_count: number; offline_count: number
        expiring_count: number; overdue_count: number; total_websites: number
        vps_expiring_count?: number; website_expiring_count?: number
        vps_overdue_count?: number; website_overdue_count?: number
        recent_alerts: number; probe_unhealthy: number; total_providers: number
        waiting_approval?: number
        host_key_pending_count?: number
        stale_scan_count?: number
      }
      expiring: { id: number; kind: string; name: string; expiry_date: string; days_left: number; detail?: string }[]
      days: number
    }>(`/api/dashboard?days=${days}`),
  })
  const s = dash.data?.stats
  const rows = (dash.data?.expiring ?? []).filter((e) => kindFilter === 'all' || e.kind === kindFilter)
  const fleetStats: [string, number | undefined, string | null][] = [
    [t('vps'), s?.total_vps, '/vps'],
    [t('online'), s?.online_count, '/vps?status=online'],
    [t('offline'), s?.offline_count, '/vps?status=offline'],
    [t('websites'), s?.total_websites, '/websites'],
    [t('providers'), s?.total_providers, '/providers'],
  ]
  const attentionStats: [string, number | undefined, string | null][] = [
    [t('expiringVPS'), s?.vps_expiring_count ?? s?.expiring_count, '/vps?filter=expiring'],
    [t('overdueVPS'), s?.vps_overdue_count ?? s?.overdue_count, '/vps?filter=overdue'],
    [t('expiringSites'), s?.website_expiring_count, '/websites?filter=expiring'],
    [t('overdueSites'), s?.website_overdue_count, '/websites?filter=overdue'],
    [t('alerts'), s?.recent_alerts, '/alerts?open=1'],
    [t('probeUnhealthy'), s?.probe_unhealthy, '/websites?filter=probe_fail'],
    [t('waitingApproval'), s?.waiting_approval, '/tasks?status=waiting_approval'],
    [t('hostKeyPending'), s?.host_key_pending_count, '/vps?filter=host_key_pending'],
    [t('staleScan'), s?.stale_scan_count, '/vps?filter=stale_scan'],
  ]
  const renderStat = ([label, val, href]: [string, number | undefined, string | null]) => {
    const n = Number(val ?? 0)
    const quiet = !n
    return (
      <div className={`card stat-card${quiet ? ' is-quiet' : ''}`} key={String(label)}>
        <div className="stat-label">{label}</div>
        <div className="stat-value">
          {href && n > 0 ? <Link to={href}>{n}</Link> : (val ?? '—')}
        </div>
      </div>
    )
  }
  return (
    <Shell>
      <h2 className="text-xl mb-3">{t('dashboard')}</h2>
      <p className="stat-section-label">{t('fleet')}</p>
      <div className="stat-grid">{fleetStats.map(renderStat)}</div>
      <p className="stat-section-label">{t('attention')}</p>
      <div className="stat-grid mb-4">{attentionStats.map(renderStat)}</div>
      <div className="card">
        <div className="flex flex-wrap gap-2 items-end mb-2">
          <h3 className="flex-1">{t('expiring')}</h3>
          <div className="field !mb-0"><label>{t('withinDays')}</label>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="field !mb-0"><label>{t('kind')}</label>
            <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}>
              <option value="all">{t('filterAll')}</option>
              <option value="vps">{t('vps')}</option>
              <option value="website">{t('websites')}</option>
            </select>
          </div>
        </div>
        {rows.length ? (
          <table className="table">
            <thead><tr><th>{t('kind')}</th><th>{t('name')}</th><th>{t('date')}</th><th>{t('days')}</th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={`${e.kind}-${e.id}`}>
                  <td>{e.kind}</td>
                  <td>
                    {e.kind === 'vps' ? <Link to={`/vps/${e.id}`}>{e.name}</Link> : e.kind === 'website' ? <Link to={`/websites?highlight=${e.id}`}>{e.name}</Link> : e.name}
                    {e.detail ? ` (${e.detail})` : ''}
                  </td>
                  <td>{e.expiry_date}</td>
                  <td className={e.days_left < 0 ? 'error' : ''}>{e.days_left}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted text-sm">{t('emptyList')}</p>
        )}
      </div>
    </Shell>
  )
}
export default DashboardPage
