import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, formatApiError } from '../api'
import type { VPS } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

function matrixBadge(status?: string) {
  if (!status) return ''
  if (status === 'running') return 'ok'
  if (status === 'stopped' || status === 'error' || status === 'abnormal') return 'err'
  if (status === 'installed' || status === 'unknown') return 'warn'
  return ''
}

export function MatrixPage() {
  const nav = useNavigate()
  const [environment, setEnvironment] = useState('')
  const [group, setGroup] = useState('')
  const [status, setStatus] = useState('')
  const [tag, setTag] = useState('')
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [scanMsg, setScanMsg] = useState('')
  const [fleetScript, setFleetScript] = useState('security-baseline')
  const qs = new URLSearchParams()
  if (environment) qs.set('environment', environment)
  if (group) qs.set('group', group)
  if (status) qs.set('status', status)
  if (tag) qs.set('tag', tag)
  const inv = useQuery({
    queryKey: ['matrix'],
    queryFn: () => api<{ vps_id: number; service_type: string; status: string; version?: string }[]>('/api/matrix'),
  })
  const vps = useQuery({
    queryKey: ['vps', 'matrix', environment, group, status, tag],
    queryFn: () => api<VPS[]>(`/api/vps?${qs.toString()}`),
  })
  const services = useMemo(() => {
    const set = new Set<string>()
    const ids = new Set((vps.data ?? []).map((v) => v.id))
    for (const i of inv.data ?? []) {
      if (ids.size === 0 || ids.has(i.vps_id)) set.add(i.service_type)
    }
    return [...set].sort()
  }, [inv.data, vps.data])
  const cell = (vpsId: number, svc: string) =>
    (inv.data ?? []).find((i) => i.vps_id === vpsId && i.service_type === svc)
  const isProblem = (st?: string) => !!st && /fail|stop|error|down|inactive|exited|unhealthy|abnormal/i.test(st)
  const rows = (vps.data ?? []).filter((v) => {
    if (!problemsOnly) return true
    return services.some((s) => isProblem(cell(v.id, s)?.status))
  })
  const scanFiltered = async () => {
    setScanMsg('')
    const ids = rows.map((v) => v.id)
    if (!ids.length) { setScanMsg(t('emptyVPS')); return }
    try {
      const tsk = await api<{ id: string }>('/api/vps/batch-scan', { method: 'POST', body: JSON.stringify({ ids }) })
      nav(`/tasks/${tsk.id}`)
    } catch (ex) {
      const msg = formatApiError(ex)
      setScanMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
    }
  }
  const runFleetScript = async () => {
    setScanMsg('')
    const ids = rows.map((v) => v.id)
    if (!ids.length) { setScanMsg(t('emptyVPS')); return }
    try {
      const scripts = await api<{ id: number; name: string; status: string }[]>('/api/scripts')
      const sc = (scripts ?? []).find((s) => s.name === fleetScript && (s.status === 'published' || s.status === 'approved'))
      if (!sc) { setScanMsg(`script "${fleetScript}" not published`); return }
      const tsk = await api<{ id: string }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          type: 'script', vps_ids: ids, dry_run: true, risk_level: 'low', confirm: false,
          payload: { script_id: sc.id, params: {} },
        }),
      })
      nav(`/tasks/${tsk.id}`)
    } catch (ex) {
      const msg = formatApiError(ex)
      setScanMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
    }
  }

  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('matrix')}</h2>
        <select className="field" style={{ width: 130 }} value={environment} onChange={(e) => setEnvironment(e.target.value)}>
          <option value="">{t('allEnv')}</option>
          <option value="production">production</option>
          <option value="testing">testing</option>
        </select>
        <select className="field" style={{ width: 130 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('allStatus')}</option>
          <option value="online">online</option>
          <option value="offline">offline</option>
          <option value="unknown">unknown</option>
        </select>
        <input className="field" style={{ width: 120 }} placeholder={t('group')} value={group} onChange={(e) => setGroup(e.target.value)} />
        <input className="field" style={{ width: 120 }} placeholder={t('tag')} value={tag} onChange={(e) => setTag(e.target.value)} />
        <label className="btn secondary">
          <input type="checkbox" className="mr-1" checked={problemsOnly} onChange={(e) => setProblemsOnly(e.target.checked)} />
          {t('problemOnly')}
        </label>
        <button className="btn secondary" disabled={!rows.length} onClick={scanFiltered}>{t('scanFiltered')}</button>
        <select className="field" style={{ width: 170 }} value={fleetScript} onChange={(e) => setFleetScript(e.target.value)} title={t('fleetScripts')}>
          <option value="security-baseline">security-baseline</option>
          <option value="docker-prune-dry">docker-prune-dry</option>
          <option value="process-top">process-top</option>
          <option value="auth-log-tail">auth-log-tail</option>
          <option value="conn-summary">conn-summary</option>
        </select>
        <button className="btn secondary" disabled={!rows.length} onClick={runFleetScript}>{t('runPublishedScript')}</button>
      </div>
      {scanMsg && <p className="muted text-sm mb-2">{scanMsg}</p>}
      <div className="card overflow-x-auto">
        <table className="table matrix">
          <thead>
            <tr>
              <th>VPS</th>
              {services.map((s) => <th key={s}>{s}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id}>
                <td><Link to={`/vps/${v.id}#host-ops`}>{v.name}</Link>
                  <div className="muted text-xs">{v.environment} · {v.status}</div>
                </td>
                {services.map((s) => {
                  const c = cell(v.id, s)
                  const badge = (
                    <span className={`badge ${matrixBadge(c?.status)}`}>{c?.status ?? '—'}</span>
                  )
                  return (
                    <td key={s} title={c?.version || undefined}>
                      {c ? <Link to={`/vps/${v.id}#host-ops`}>{badge}</Link> : badge}
                      {c?.version && <div className="muted text-xs mt-0.5">{c.version}</div>}
                      {c && isProblem(c.status) && (
                        <div className="mt-0.5">
                          <Link className="text-xs" to={`/tasks?type=upgrade&module=${encodeURIComponent(s)}&vps=${v.id}`}>{t('upgradeTask')}</Link>
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!services.length && <p className="muted">No inventory yet — run a scan on a VPS.</p>}
      </div>
    </Shell>
  )
}
export default MatrixPage
