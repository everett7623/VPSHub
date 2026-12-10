import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../api'
import { t } from '../i18n'

const ALERT_KIND_HINT: Record<string, string> = {
  vps_expiry: 'days_before = alert N days before VPS expires',
  website_expiry: 'days_before = alert N days before website expires',
  cert_expiring: 'days_before = cert not_after within N days',
  disk_high: 'threshold = disk used % (e.g. 90)',
  mem_low: 'threshold = free mem % floor (e.g. 10)',
  load_high: 'threshold = load1 (e.g. 4)',
  security_updates: 'threshold = pending security package count',
  http_probe: 'fires when probe fails (threshold unused)',
  vps_offline: 'fires when status=offline (threshold unused)',
  login_locked: 'fires on account lock (threshold unused)',
  login_failed: 'fires on failed login burst (threshold unused)',
  expectation_gap: 'fires when expected service missing',
  task_failed: 'fires when task fails',
  host_key_changed: 'fires on host key mismatch',
  ssh_fail: 'fires on SSH connectivity fail',
  systemd_failed: 'fires when failed units present',
  docker_unhealthy: 'fires when unhealthy containers present',
}

export function AlertRulesPage({ shell }: { shell: (n: ReactNode) => ReactNode }) {
  type Rule = {
    id: number; name: string; kind: string; enabled: boolean; days_before: number
    threshold?: number | null; notify_channels?: string
  }
  const kinds = [
    'vps_expiry', 'website_expiry', 'http_probe', 'vps_offline',
    'disk_high', 'mem_low', 'load_high', 'cert_expiring', 'security_updates',
    'systemd_failed', 'docker_unhealthy', 'host_key_changed', 'ssh_fail', 'task_failed',
    'login_locked', 'login_failed', 'expectation_gap',
  ]
  const channelOpts = ['webhook', 'telegram', 'smtp']
  const [rules, setRules] = useState<Rule[]>([])
  const [name, setName] = useState('expiry')
  const [kind, setKind] = useState('vps_expiry')
  const [threshold, setThreshold] = useState('')
  const load = () => api<Rule[]>('/api/alert-rules').then((r) => setRules(r ?? []))
  useEffect(() => { load().catch(() => setRules([])) }, [])
  const save = async (r: Rule, patch: Partial<Rule>) => {
    await api(`/api/alert-rules/${r.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: r.name,
        kind: r.kind,
        enabled: patch.enabled ?? r.enabled,
        days_before: patch.days_before ?? r.days_before,
        threshold: patch.threshold !== undefined ? patch.threshold : r.threshold,
        notify_channels: patch.notify_channels ?? r.notify_channels ?? '["webhook","telegram","smtp"]',
      }),
    })
    load()
  }
  return shell(
    <div>
      <h2 className="text-xl mb-3">{t('alertRules')}</h2>
      <p className="muted text-sm mb-3">
        {t('alertRulesHint')}
      </p>
      <div className="card mb-4">
        <h3 className="form-section-title">{t('newAlertRule')}</h3>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="field !mb-0"><label>{t('name')}</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('kind')}</label>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <div className="field !mb-0"><label>{t('threshold')}</label>
            <input style={{ width: 88 }} value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="e.g. 90" /></div>
          <button className="btn" onClick={async () => {
            const body: Record<string, unknown> = {
              name, kind, days_before: 14, enabled: true, notify_channels: '["webhook","telegram","smtp"]',
            }
            const tv = parseFloat(threshold)
            if (!Number.isNaN(tv)) body.threshold = tv
            await api('/api/alert-rules', { method: 'POST', body: JSON.stringify(body) })
            load()
          }}>{t('create')}</button>
        </div>
        {ALERT_KIND_HINT[kind] && <p className="muted text-xs mt-2">{ALERT_KIND_HINT[kind]}</p>}
      </div>
      <p className="stat-section-label">{t('catalog')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('kind')}</th><th>{t('days')}</th><th>{t('threshold')}</th><th>{t('channels')}</th><th>{t('status')}</th><th></th></tr></thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id} className={r.enabled ? undefined : 'is-quiet'}>
                <td>{r.name}</td>
                <td className="text-sm muted">{r.kind}</td>
                <td>
                  <input className="field !mb-0" style={{ width: 72 }} type="number" value={r.days_before}
                    onChange={(e) => setRules((cur) => cur.map((x) => x.id === r.id ? { ...x, days_before: Number(e.target.value) } : x))}
                    onBlur={(e) => save(r, { days_before: Number(e.target.value) })} />
                </td>
                <td>
                  <input className="field !mb-0" style={{ width: 72 }} type="number" value={r.threshold ?? ''}
                    onChange={(e) => setRules((cur) => cur.map((x) => x.id === r.id ? { ...x, threshold: e.target.value === '' ? null : Number(e.target.value) } : x))}
                    onBlur={(e) => save(r, { threshold: e.target.value === '' ? null : Number(e.target.value) })} />
                </td>
                <td>
                  <div className="flex flex-wrap gap-1 text-xs">
                    {channelOpts.map((ch) => {
                      let cur: string[] = []
                      try { cur = JSON.parse(r.notify_channels || '[]') } catch { cur = [] }
                      if (!Array.isArray(cur)) cur = []
                      const on = cur.includes(ch)
                      return (
                        <button key={ch} type="button" className={`btn secondary ${on ? '' : 'opacity-45'}`}
                          onClick={() => {
                            const next = on ? cur.filter((x) => x !== ch) : [...cur, ch]
                            const json = JSON.stringify(next)
                            setRules((rows) => rows.map((x) => x.id === r.id ? { ...x, notify_channels: json } : x))
                            save(r, { notify_channels: json })
                          }}>{ch}</button>
                      )
                    })}
                  </div>
                </td>
                <td>
                  <button className="btn secondary" onClick={() => save(r, { enabled: !r.enabled })}>
                    <span className={`badge ${r.enabled ? 'ok' : ''}`}>{r.enabled ? 'on' : 'off'}</span>
                  </button>
                </td>
                <td className="flex flex-wrap gap-1">
                  <button className="btn secondary" onClick={() => save(r, {})}>{t('save')}</button>
                  <button className="btn secondary" onClick={async () => { await api(`/api/alert-rules/${r.id}`, { method: 'DELETE' }); load() }}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rules.length && <p className="muted text-sm p-3">{t('emptyList')}</p>}
      </div>
    </div>,
  )
}
export default AlertRulesPage
