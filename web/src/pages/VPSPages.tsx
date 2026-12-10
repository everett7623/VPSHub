import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, lazy, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, apiUrl, formatApiError, unlockViewToken } from '../api'
import type { Provider, VPS } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'
import { useMe } from '../lib/useMe'
import { HostOps } from '../ops/HostOps'
import { CheckupPanel } from '../ops/CheckupPanel'
import { ChangeSnapshots, DisablePasswordButton, ExpectationsPanel, MaintenanceWindowsEditor, MetricsHistory, ScanDiff, VPSPicker } from '../ops/VpsWidgets'

const LazyWebSSH = lazy(() => import('../ops/WebSSH'))
const LazySFTPBrowser = lazy(() => import('../ops/SFTPBrowser'))

function MaintenanceStatusBadge({ id }: { id: string }) {
  const st = useQuery({
    queryKey: ['maint', id],
    queryFn: () => api<{ unrestricted: boolean; in_window: boolean; weekday: number; now: string }>(`/api/vps/${id}/maintenance-status`),
    refetchInterval: 60_000,
  })
  if (!st.data) return null
  if (st.data.unrestricted) {
    return <p className="muted text-xs mt-1">{t('maintUnrestricted')}</p>
  }
  return (
    <p className={`text-xs mt-1 ${st.data.in_window ? 'ok' : 'warn'}`}>
      {st.data.in_window ? t('maintInside') : t('maintOutside')} (weekday {st.data.weekday})
    </p>
  )
}

export function VPSList() {
  const nav = useNavigate()
  const initialStatus = new URLSearchParams(window.location.search).get('status') || ''
  const initialExpiry = new URLSearchParams(window.location.search).get('filter') || ''
  const initialProvider = new URLSearchParams(window.location.search).get('provider_id') || ''
  const [q, setQ] = useState('')
  const [environment, setEnvironment] = useState('')
  const [status, setStatus] = useState(initialStatus)
  const [expiryFilter, setExpiryFilter] = useState(initialExpiry)
  const [hostKeyFilter, setHostKeyFilter] = useState(initialExpiry === 'host_key_pending')
  const [staleScanFilter, setStaleScanFilter] = useState(initialExpiry === 'stale_scan')
  const [probeFailFilter, setProbeFailFilter] = useState(initialExpiry === 'probe_fail')
  const [providerID, setProviderID] = useState(initialProvider)
  const [group, setGroup] = useState('')
  const [tag, setTag] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [mode, setMode] = useState('normal_tasks')
  const [batchProvider, setBatchProvider] = useState('')
  const [fleetScript, setFleetScript] = useState('security-baseline')
  const [msg, setMsg] = useState('')
  const [testResults, setTestResults] = useState<{
    id: number; name: string; ok: boolean; error?: string; host_key_pending?: string
  }[] | null>(null)
  const [showTrash, setShowTrash] = useState(false)
  const providers = useQuery({ queryKey: ['providers'], queryFn: () => api<Provider[]>('/api/providers') })
  const qs = new URLSearchParams()
  if (q) qs.set('q', q)
  if (environment) qs.set('environment', environment)
  if (status) qs.set('status', status)
  if (group) qs.set('group', group)
  if (tag) qs.set('tag', tag)
  if (providerID) qs.set('provider_id', providerID)
  const list = useQuery({
    queryKey: ['vps', q, environment, status, group, tag, providerID],
    queryFn: () => api<VPS[]>(`/api/vps?${qs.toString()}`),
  })
  const trash = useQuery({
    queryKey: ['vps-deleted'],
    queryFn: () => api<(VPS & { deleted_at?: string })[]>('/api/vps/deleted'),
    enabled: showTrash,
  })
  const [now] = useState(() => Date.now())
  const isStaleScan = (v: VPS) => {
    if (!v.last_scan_at) return true
    return (now - new Date(v.last_scan_at).getTime()) > 7 * 86400000
  }
  const rows = (list.data ?? []).filter((v) => {
    if (hostKeyFilter || expiryFilter === 'host_key_pending') return !!v.host_key_pending
    if (staleScanFilter || expiryFilter === 'stale_scan') return isStaleScan(v)
    if (probeFailFilter || expiryFilter === 'probe_fail') return !!v.http_probe_enabled && !v.http_probe_healthy
    if (!expiryFilter) return true
    if (!v.expires_at) return false
    const left = (new Date(v.expires_at).getTime() - now) / 86400000
    if (expiryFilter === 'overdue') return left < 0
    if (expiryFilter === 'expiring') return left >= 0 && left < 30
    return true
  })
  const relTime = (iso?: string) => {
    if (!iso) return t('neverScanned')
    const ms = now - new Date(iso).getTime()
    const d = Math.floor(ms / 86400000)
    if (d >= 1) return `${d}d`
    const h = Math.floor(ms / 3600000)
    if (h >= 1) return `${h}h`
    const m = Math.max(1, Math.floor(ms / 60000))
    return `${m}m`
  }
  const toggle = (id: number) => setPicked((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])
  const apply = async (fields: Record<string, string | number>) => {
    setMsg('')
    setTestResults(null)
    try {
      await api('/api/vps/batch', { method: 'POST', body: JSON.stringify({ ids: picked, fields }) })
      setMsg(`Updated ${picked.length}`)
      list.refetch()
    } catch (ex) {
      const msg = formatApiError(ex)
      setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
    }
  }
  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('vps')}</h2>
        <input className="field" style={{ width: 180 }} placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="field" style={{ width: 120 }} placeholder={t('group')} value={group} onChange={(e) => setGroup(e.target.value)} />
        <input className="field" style={{ width: 100 }} placeholder={t('tag')} value={tag} onChange={(e) => setTag(e.target.value)} />
        <select className="field" style={{ width: 140 }} value={environment} onChange={(e) => setEnvironment(e.target.value)}>
          <option value="">{t('allEnv')}</option>
          <option value="production">production</option>
          <option value="testing">testing</option>
        </select>
        <select className="field" style={{ width: 140 }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('allStatus')}</option>
          <option value="online">online</option>
          <option value="offline">offline</option>
          <option value="unknown">unknown</option>
        </select>
        <select className="field" style={{ width: 160 }} value={hostKeyFilter ? 'host_key_pending' : staleScanFilter ? 'stale_scan' : probeFailFilter ? 'probe_fail' : expiryFilter} onChange={(e) => {
          const v = e.target.value
          const pending = v === 'host_key_pending'
          const stale = v === 'stale_scan'
          const probe = v === 'probe_fail'
          setHostKeyFilter(pending)
          setStaleScanFilter(stale)
          setProbeFailFilter(probe)
          setExpiryFilter(pending || stale || probe ? '' : v)
          const sp = new URLSearchParams(window.location.search)
          if (v) sp.set('filter', v); else sp.delete('filter')
          const qstr = sp.toString()
          window.history.replaceState(null, '', apiUrl(qstr ? `/vps?${qstr}` : '/vps'))
        }}>
          <option value="">{t('filterAll')}</option>
          <option value="expiring">{t('expiringSoon')}</option>
          <option value="overdue">{t('overdue')}</option>
          <option value="host_key_pending">{t('hostKeyPending')}</option>
          <option value="stale_scan">{t('staleScan')}</option>
          <option value="probe_fail">{t('probeFail')}</option>
        </select>
        <select className="field" style={{ width: 160 }} value={providerID} onChange={(e) => {
          const v = e.target.value
          setProviderID(v)
          const sp = new URLSearchParams(window.location.search)
          if (v) sp.set('provider_id', v); else sp.delete('provider_id')
          const qstr = sp.toString()
          window.history.replaceState(null, '', apiUrl(qstr ? `/vps?${qstr}` : '/vps'))
        }}>
          <option value="">{t('providers')}</option>
          {(providers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <Link className="btn" to="/vps/new">{t('addVPS')}</Link>
        <label className="btn secondary">
          {t('import')}
          <input className="hidden" type="file" accept=".csv,text/csv" onChange={async (e) => {
            const input = e.target
            const file = input.files?.[0]
            if (!file) return
            const body = new FormData()
            body.append('file', file)
            try {
              const r = await api<{ created: number }>('/api/vps/import', { method: 'POST', body })
              setMsg(t('importedN').replace('{n}', String(r.created ?? 0)))
              list.refetch()
            } catch (ex) {
              const err = ex as Error & { code?: string }
              setMsg(err.code === 'vault_locked' || err.message === 'vault_locked'
                ? t('vaultLockedHint')
                : `${t('importFailed')}: ${err.message}`)
            } finally {
              input.value = ''
            }
          }} />
        </label>
        <button className="btn secondary" onClick={async () => {
          const res = await fetch(apiUrl('/api/vps/export'), { credentials: 'include' })
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = 'vpshub-vps.csv'
          a.click()
          URL.revokeObjectURL(url)
        }}>{t('export')}</button>
        <button className="btn secondary" onClick={() => setShowTrash((v) => !v)}>{showTrash ? t('hideTrash') : t('trash')}</button>
      </div>
      {showTrash && (
        <div className="card mb-4">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <h3 className="text-sm flex-1">{t('trash')}</h3>
            {(trash.data ?? []).length > 0 && (
              <button className="btn secondary" onClick={async () => {
                if (!confirm(t('confirmEmptyTrash').replace('{n}', String((trash.data ?? []).length)))) return
                await api('/api/vps/purge-batch', {
                  method: 'POST',
                  body: JSON.stringify({ confirm: true, all: true }),
                })
                trash.refetch()
                setMsg('Trash emptied')
              }}>{t('emptyTrash')}</button>
            )}
          </div>
          {(trash.data ?? []).length === 0 && <p className="muted text-sm">{t('emptyList')}</p>}
          <table className="table">
            <tbody>
              {(trash.data ?? []).map((v) => (
                <tr key={v.id}>
                  <td>{v.name}</td>
                  <td className="muted">{v.host}</td>
                  <td className="muted text-xs">{v.deleted_at ? new Date(v.deleted_at).toLocaleString() : ''}</td>
                  <td className="flex gap-2">
                    <button className="btn secondary" onClick={async () => {
                      await api(`/api/vps/${v.id}/restore`, { method: 'POST' })
                      trash.refetch()
                      list.refetch()
                    }}>{t('restoreVPS')}</button>
                    <button className="btn secondary" onClick={async () => {
                      if (!confirm(t('confirmPurgeVPS').replace('{name}', v.name))) return
                      await api(`/api/vps/${v.id}/purge`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
                      trash.refetch()
                    }}>{t('purge')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {picked.length > 0 && (
        <div className="card mb-4 flex flex-wrap gap-2 items-end">
          <span className="text-sm">{t('selectedN').replace('{n}', String(picked.length))}</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="readonly_monitor">readonly_monitor</option>
            <option value="normal_tasks">normal_tasks</option>
            <option value="high_risk_allowed">high_risk_allowed</option>
            <option value="no_changes">no_changes</option>
          </select>
          <button className="btn secondary" onClick={() => apply({ op_mode: mode })}>{t('setMode')}</button>
          <button className="btn secondary" onClick={() => apply({ environment: 'production' })}>{t('markProd')}</button>
          <button className="btn secondary" onClick={() => apply({ environment: 'testing' })}>{t('markTest')}</button>
          <button className="btn secondary" onClick={() => {
            const raw = prompt(t('tagsComma'), '')
            if (raw == null) return
            const tags = JSON.stringify(raw.split(',').map((s) => s.trim()).filter(Boolean))
            apply({ tags })
          }}>{t('setTags')}</button>
          <button className="btn secondary" onClick={() => {
            const g = prompt(t('group'), '')
            if (g == null) return
            apply({ group_name: g })
          }}>{t('setGroup')}</button>
          <button className="btn secondary" onClick={() => {
            const g = prompt(t('region'), '')
            if (g == null) return
            apply({ region: g })
          }}>{t('setRegion')}</button>
          <select className="field !mb-0" style={{ width: 140 }} value={batchProvider} onChange={(e) => setBatchProvider(e.target.value)}>
            <option value="">{t('providers')}…</option>
            {(providers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn secondary" disabled={!batchProvider} onClick={() => {
            const p = (providers.data ?? []).find((x) => String(x.id) === batchProvider)
            if (!p) return
            apply({ provider_id: p.id, provider: p.name })
          }}>{t('assignProvider')}</button>
          <button className="btn secondary" onClick={async () => {
            setMsg(''); setTestResults(null)
            try {
              const tsk = await api<{ id: string }>('/api/vps/batch-scan', { method: 'POST', body: JSON.stringify({ ids: picked }) })
              nav(`/tasks/${tsk.id}`)
            } catch (ex) {
              const msg = formatApiError(ex)
              setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
            }
          }}>{t('scan')}</button>
          <select className="field !mb-0" style={{ width: 180 }} value={fleetScript} onChange={(e) => setFleetScript(e.target.value)}>
            <option value="security-baseline">security-baseline</option>
            <option value="docker-prune-dry">docker-prune-dry</option>
            <option value="process-top">process-top</option>
            <option value="auth-log-tail">auth-log-tail</option>
            <option value="conn-summary">conn-summary</option>
            <option value="disk-inodes">disk-inodes</option>
            <option value="apt-autoremove-dry">apt-autoremove-dry</option>
          </select>
          <button className="btn secondary" onClick={async () => {
            setMsg(''); setTestResults(null)
            try {
              const scripts = await api<{ id: number; name: string; status: string }[]>('/api/scripts')
              const sc = (scripts ?? []).find((s) => s.name === fleetScript && (s.status === 'published' || s.status === 'approved'))
              if (!sc) { setMsg(t('scriptNotPublished').replace('{name}', fleetScript)); return }
              const tsk = await api<{ id: string }>('/api/tasks', {
                method: 'POST',
                body: JSON.stringify({
                  type: 'script', vps_ids: picked, dry_run: true, risk_level: 'low', confirm: false,
                  payload: { script_id: sc.id, params: {} },
                }),
              })
              nav(`/tasks/${tsk.id}`)
            } catch (ex) {
              const msg = formatApiError(ex)
              setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
            }
          }}>{t('runPublishedScript')}</button>
          <button className="btn secondary" onClick={async () => {
            setMsg(''); setTestResults(null)
            try {
              const res = await api<{ results: {
                id: number; name: string; ok: boolean; error?: string
                host_key_pending?: string; status_updated?: string
              }[] }>('/api/vps/batch-test', { method: 'POST', body: JSON.stringify({ ids: picked }) })
              list.refetch()
              setTestResults(res.results)
              const bad = res.results.filter((r) => !r.ok)
              if (!bad.length) setMsg(`All ${res.results.length} reachable`)
              else setMsg(`${bad.length}/${res.results.length} failed`)
            } catch (ex) {
              const msg = formatApiError(ex)
              setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
            }
          }}>{t('testSSH')}</button>
        </div>
      )}
      {msg && <p className="muted mb-3">{msg}</p>}
      {testResults && (
        <ul className="card mb-3 text-sm space-y-1">
          {testResults.map((r) => (
            <li key={r.id} className={r.ok ? 'muted' : 'error'}>
              <Link to={`/vps/${r.id}`}>{r.name}</Link>
              {': '}
              {r.ok ? 'ok' : (r.error || 'fail')}
              {r.host_key_pending ? <> · <Link to={`/vps/${r.id}`}>{t('confirmHostKeyLink')}</Link></> : null}
            </li>
          ))}
        </ul>
      )}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th><input type="checkbox" checked={rows.length > 0 && picked.length === rows.length} onChange={(e) => setPicked(e.target.checked ? rows.map((v) => v.id) : [])} /></th>
              <th>{t('name')}</th><th>{t('host')}</th><th>{t('group')}</th><th>{t('env')}</th><th>{t('mode')}</th><th>{t('status')}</th><th>{t('lastScan')}</th><th>{t('expiry')}</th><th>{t('probe')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const expiring = v.expires_at && (new Date(v.expires_at).getTime() - now) < 14 * 86400000
              const probe = !v.http_probe_enabled ? '—' : v.http_probe_healthy ? 'ok' : 'fail'
              const stale = isStaleScan(v)
              return (
              <tr key={v.id}>
                <td><input type="checkbox" checked={picked.includes(v.id)} onChange={() => toggle(v.id)} /></td>
                <td>
                  <Link to={`/vps/${v.id}`}>{v.name}</Link>
                  {v.host_key_pending ? <> <span className="badge warn">{t('hostKeyPending')}</span></> : null}
                </td>
                <td className="muted">{v.host}:{v.ssh_port}</td>
                <td>{v.group_name}</td>
                <td>{v.environment}</td>
                <td>{v.op_mode}</td>
                <td><span className={`badge ${v.status === 'online' ? 'ok' : ''}`}>{v.status}</span></td>
                <td className={`text-xs ${stale ? 'warn' : 'muted'}`} title={v.last_scan_at || ''}>{relTime(v.last_scan_at)}</td>
                <td className={`text-xs ${expiring ? 'warn' : 'muted'}`}>
                  {v.expires_at ? new Date(v.expires_at).toLocaleDateString() : '—'}
                  {v.monthly_cost != null ? ` · ${v.currency || ''} ${v.monthly_cost}` : ''}
                </td>
                <td><span className={`badge ${probe === 'ok' ? 'ok' : probe === 'fail' ? 'err' : ''}`}>{probe}</span></td>
              </tr>
              )
            })}
          </tbody>
        </table>
        {list.isLoading && <p className="muted">{t('loading')}</p>}
        {!list.isLoading && rows.length === 0 && <p className="muted text-sm p-3">{t('emptyVPS')}</p>}
      </div>
    </Shell>
  )
}

function VPSForm({ initial }: { initial?: Partial<VPS> }) {
  const nav = useNavigate()
  const providers = useQuery({ queryKey: ['providers'], queryFn: () => api<Provider[]>('/api/providers') })
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    host: initial?.host ?? '',
    ssh_port: initial?.ssh_port ?? 22,
    ssh_user: initial?.ssh_user ?? 'root',
    auth_method: initial?.auth_method ?? 'password',
    provider: initial?.provider ?? '',
    region: initial?.region ?? '',
    group_name: initial?.group_name ?? '',
    environment: initial?.environment ?? 'production',
    op_mode: initial?.op_mode ?? 'normal_tasks',
    notes: initial?.notes ?? '',
    tags: initial?.tags ?? '[]',
    maintenance_windows: initial?.maintenance_windows ?? '[]',
    server_type: initial?.server_type ?? 'vps',
    renewal_cycle: initial?.renewal_cycle ?? 'monthly',
    currency: initial?.currency ?? 'USD',
    expires_at: initial?.expires_at ?? '',
    purchase_date: initial?.purchase_date ?? '',
    http_probe_url: initial?.http_probe_url ?? '',
    bandwidth: initial?.bandwidth ?? '',
    sftp_root: initial?.sftp_root ?? '',
    socks_proxy: initial?.socks_proxy ?? '',
    jump_host_id: initial?.jump_host_id ? String(initial.jump_host_id) : '',
    provider_id: initial?.provider_id ? String(initial.provider_id) : '',
    monthly_cost: initial?.monthly_cost != null ? String(initial.monthly_cost) : '',
    purchase_price: initial?.purchase_price != null ? String(initial.purchase_price) : '',
    cpu_cores: initial?.cpu_cores != null ? String(initial.cpu_cores) : '',
    ram_gb: initial?.ram_gb != null ? String(initial.ram_gb) : '',
    disk_gb: initial?.disk_gb != null ? String(initial.disk_gb) : '',
    ipv4: initial?.ipv4 ?? '',
    ipv6: initial?.ipv6 ?? '',
    panel_type: initial?.panel_type ?? '',
    panel_url: initial?.panel_url ?? '',
    panel_username: initial?.panel_username ?? '',
  })
  const [autoRenewal, setAutoRenewal] = useState(!!initial?.auto_renewal)
  const [probeOn, setProbeOn] = useState(!!initial?.http_probe_enabled)
  const [password, setPassword] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [sudoPass, setSudoPass] = useState('')
  const [tagText, setTagText] = useState(() => {
    try {
      const arr = JSON.parse(initial?.tags || '[]') as string[]
      return Array.isArray(arr) ? arr.join(', ') : ''
    } catch { return '' }
  })
  const [err, setErr] = useState('')
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      const tags = JSON.stringify(tagText.split(',').map((s) => s.trim()).filter(Boolean))
      const numOrNull = (s: string) => {
        if (!s.trim()) return null
        const n = Number(s)
        return Number.isFinite(n) ? n : null
      }
      const body = {
        ...form,
        tags,
        maintenance_windows: form.maintenance_windows || '[]',
        jump_host_id: form.jump_host_id ? Number(form.jump_host_id) : null,
        provider_id: form.provider_id ? Number(form.provider_id) : null,
        expires_at: form.expires_at || null,
        purchase_date: form.purchase_date || null,
        monthly_cost: numOrNull(form.monthly_cost),
        purchase_price: numOrNull(form.purchase_price),
        cpu_cores: numOrNull(form.cpu_cores),
        ram_gb: numOrNull(form.ram_gb),
        disk_gb: numOrNull(form.disk_gb),
        auto_renewal: autoRenewal,
        http_probe_enabled: probeOn,
      }
      let id = initial?.id
      if (id) {
        await api(`/api/vps/${id}`, { method: 'PUT', body: JSON.stringify({ ...body, id }) })
      } else {
        const created = await api<VPS>('/api/vps', { method: 'POST', body: JSON.stringify(body) })
        id = created.id
      }
      if (password || privateKey || passphrase || sudoPass) {
        await api(`/api/vps/${id}/credentials`, {
          method: 'POST',
          body: JSON.stringify({
            password: password || undefined,
            private_key: privateKey || undefined,
            passphrase: passphrase || undefined,
            sudo_password: sudoPass || undefined,
          }),
        })
      }
      nav(`/vps/${id}`)
    } catch (ex) {
      setErr((ex as Error).message)
    }
  }

  return (
    <form className="card max-w-xl" onSubmit={submit}>
      <div className="field"><label>{t('name')}</label><input value={form.name} onChange={(e) => set('name', e.target.value)} required /></div>
      <div className="field"><label>{t('host')}</label><input value={form.host} onChange={(e) => set('host', e.target.value)} required /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('port')}</label><input type="number" value={form.ssh_port} onChange={(e) => set('ssh_port', Number(e.target.value))} /></div>
        <div className="field">
          <label>{t('sshUser')} {form.ssh_user === 'root' && <span className="warn text-xs">high-risk</span>}</label>
          <input value={form.ssh_user} onChange={(e) => set('ssh_user', e.target.value)} />
          {form.ssh_user === 'root' && <p className="muted text-xs mt-1">{t('rootRiskHint')}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('authMethod')}</label>
          <select value={form.auth_method} onChange={(e) => set('auth_method', e.target.value)}>
            <option value="password">password</option>
            <option value="key">key</option>
            <option value="key_password">key+password</option>
          </select>
        </div>
        <div className="field"><label>{t('group')}</label><input value={form.group_name} onChange={(e) => set('group_name', e.target.value)} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('providers')}</label>
          <select value={form.provider_id} onChange={(e) => {
            const id = e.target.value
            set('provider_id', id)
            const p = (providers.data ?? []).find((x) => String(x.id) === id)
            if (p) set('provider', p.name)
          }}>
            <option value="">—</option>
            {(providers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('region')}</label><input value={form.region} onChange={(e) => set('region', e.target.value)} /></div>
      </div>
      <div className="field"><label>{t('tagsComma')}</label><input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="prod, edge" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('env')}</label>
          <select value={form.environment} onChange={(e) => set('environment', e.target.value)}>
            <option value="production">production</option>
            <option value="testing">testing</option>
          </select>
        </div>
        <div className="field"><label>{t('mode')}</label>
          <select value={form.op_mode} onChange={(e) => set('op_mode', e.target.value)}>
            <option value="readonly_monitor">readonly_monitor — scan/probe only</option>
            <option value="normal_tasks">normal_tasks — medium risk OK</option>
            <option value="high_risk_allowed">high_risk_allowed — high/critical after approval</option>
            <option value="no_changes">no_changes — block all mutations</option>
          </select>
        </div>
      </div>
      <p className="muted text-xs mb-3 -mt-1">{t('opModeHint')}</p>
      <div className="field"><label>{t('expiry')}</label><input type="date" value={form.expires_at} onChange={(e) => set('expires_at', e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('renewal')}</label>
          <select value={form.renewal_cycle} onChange={(e) => set('renewal_cycle', e.target.value)}>
            <option value="monthly">monthly</option>
            <option value="quarterly">quarterly</option>
            <option value="yearly">yearly</option>
          </select>
        </div>
        <div className="field"><label>{t('currency')}</label><input value={form.currency} onChange={(e) => set('currency', e.target.value)} /></div>
      </div>
      <p className="text-sm mb-1">{t('billing')}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('monthlyCost')}</label><input value={form.monthly_cost} onChange={(e) => set('monthly_cost', e.target.value)} /></div>
        <div className="field"><label>{t('purchasePrice')}</label><input value={form.purchase_price} onChange={(e) => set('purchase_price', e.target.value)} /></div>
        <div className="field"><label>{t('purchaseDate')}</label><input type="date" value={form.purchase_date} onChange={(e) => set('purchase_date', e.target.value)} /></div>
        <div className="field"><label>{t('serverType')}</label><input value={form.server_type} onChange={(e) => set('server_type', e.target.value)} /></div>
        <div className="field"><label>{t('cpuCores')}</label><input value={form.cpu_cores} onChange={(e) => set('cpu_cores', e.target.value)} /></div>
        <div className="field"><label>{t('ramGB')}</label><input value={form.ram_gb} onChange={(e) => set('ram_gb', e.target.value)} /></div>
        <div className="field"><label>{t('diskGB')}</label><input value={form.disk_gb} onChange={(e) => set('disk_gb', e.target.value)} /></div>
        <div className="field"><label>{t('bandwidth')}</label><input value={form.bandwidth} onChange={(e) => set('bandwidth', e.target.value)} /></div>
        <div className="field"><label>IPv4</label><input value={form.ipv4} onChange={(e) => set('ipv4', e.target.value)} /></div>
        <div className="field"><label>IPv6</label><input value={form.ipv6} onChange={(e) => set('ipv6', e.target.value)} /></div>
        <div className="field"><label>{t('panelType')}</label><input value={form.panel_type} onChange={(e) => set('panel_type', e.target.value)} placeholder="none / cpanel / …" /></div>
        <div className="field"><label>{t('panelUrl')}</label><input value={form.panel_url} onChange={(e) => set('panel_url', e.target.value)} /></div>
        <div className="field"><label>{t('panelUser')}</label><input value={form.panel_username} onChange={(e) => set('panel_username', e.target.value)} /></div>
      </div>
      <label className="flex gap-2 text-sm mb-2"><input type="checkbox" checked={autoRenewal} onChange={(e) => setAutoRenewal(e.target.checked)} /> {t('autoRenewal')}</label>
      <label className="flex gap-2 text-sm mb-2"><input type="checkbox" checked={probeOn} onChange={(e) => setProbeOn(e.target.checked)} /> {t('httpProbe')}</label>
      <div className="field"><label>{t('probeUrl')}</label><input value={form.http_probe_url} onChange={(e) => set('http_probe_url', e.target.value)} /></div>
      <div className="field"><label>{t('jumpHost')}</label><VPSPicker value={form.jump_host_id} onChange={(v) => set('jump_host_id', v)} /></div>
      <div className="field"><label>{t('socksProxy')}</label><input value={form.socks_proxy} onChange={(e) => set('socks_proxy', e.target.value)} placeholder="127.0.0.1:1080" /></div>
      <div className="field"><label>{t('sftpRoot')}</label><input value={form.sftp_root} onChange={(e) => set('sftp_root', e.target.value)} placeholder="/var/backups" /></div>
      <div className="field"><label>{t('maintenanceWindows')}</label>
        <MaintenanceWindowsEditor value={form.maintenance_windows} onChange={(v) => set('maintenance_windows', v)} />
      </div>
      <div className="field"><label>{t('sshPasswordEnc')}</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <div className="field"><label>{t('privateKeyPem')}</label>
        <textarea rows={3} value={privateKey} onChange={(e) => setPrivateKey(e.target.value)} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label>{t('keyPassphrase')}</label>
          <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} /></div>
        <div className="field"><label>{t('sudoPassword')}</label>
          <input type="password" value={sudoPass} onChange={(e) => setSudoPass(e.target.value)} /></div>
      </div>
      <div className="field"><label>{t('notes')}</label><textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={3} /></div>
      {err && <p className="error">{err}</p>}
      <button className="btn" type="submit">{t('save')}</button>
    </form>
  )
}

export function VPSNew() {
  return <Shell><h2 className="text-xl mb-3">{t('addVPS')}</h2><VPSForm /></Shell>
}

export function VPSDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const q = useQueryClient()
  const vps = useQuery({ queryKey: ['vps', id], queryFn: () => api<VPS>(`/api/vps/${id}`) })
  const [scanTick, setScanTick] = useState(0)
  const [msg, setMsg] = useState('')
  const [pendingFP, setPendingFP] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '')
    if (!vps.data || (hash !== 'host-ops' && hash !== 'expectations' && hash !== 'checkup')) return
    const t = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
    return () => window.clearTimeout(t)
  }, [vps.data, id])

  const test = async (confirm = false) => {
    setErr(''); setMsg('')
    try {
      const res = await api<{ output: string; fingerprint?: string }>(`/api/vps/${id}/test${confirm ? '?confirm_hostkey=1' : ''}`, { method: 'POST' })
      setMsg(res.output)
      q.invalidateQueries({ queryKey: ['vps', id] })
    } catch (ex) {
      const e = ex as Error & { status?: number; data?: { fingerprint?: string; error?: string } }
      if (e.status === 409 && e.data?.fingerprint) {
        setPendingFP(e.data.fingerprint)
      }
      setErr(e.message)
    }
  }

  const confirmHK = async () => {
    await api(`/api/vps/${id}/hostkey/confirm`, { method: 'POST' })
    setPendingFP('')
    await test(true)
  }

  const runScan = async () => {
    setErr('')
    try {
      await api(`/api/vps/${id}/scan`, { method: 'POST' })
      setScanTick((n) => n + 1)
      q.invalidateQueries({ queryKey: ['vps', id] })
      q.invalidateQueries({ queryKey: ['metrics', id] })
      setMsg(t('scanCompleted'))
    } catch (ex) { setErr((ex as Error).message) }
  }

  if (!vps.data) return <Shell><p className="muted">{t('loading')}</p></Shell>
  const v = vps.data
  const readOnly = v.op_mode === 'readonly_monitor' || v.op_mode === 'no_changes'

  return (
    <Shell>
      <div className="flex gap-3 items-start mb-3">
        <div className="min-w-0">
          <h2 className="text-xl leading-tight">{v.name}</h2>
          <p className="muted text-sm mt-0.5">{v.ssh_user}@{v.host}:{v.ssh_port}{v.ssh_user === 'root' ? ' · root (high-risk)' : ''}</p>
          {(v.jump_host_id || v.socks_proxy) && (
            <p className="muted text-xs mt-1">
              {v.jump_host_id ? <>Jump: <Link to={`/vps/${v.jump_host_id}`}>#{v.jump_host_id}</Link></> : null}
              {v.jump_host_id && v.socks_proxy ? ' · ' : ''}
              {v.socks_proxy ? `SOCKS5 ${v.socks_proxy}` : ''}
            </p>
          )}
          {v.maintenance_windows && v.maintenance_windows !== '[]' && (
            <p className="muted text-xs mt-0.5 truncate" title={v.maintenance_windows}>Windows: {v.maintenance_windows}</p>
          )}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn secondary" onClick={() => test(false)}>{t('testSSH')}</button>
          <button className="btn secondary" onClick={runScan}>{t('scan')}</button>
          <button className="btn secondary" disabled={readOnly} onClick={async () => {
            if (!confirm(t('confirmConvertKey'))) return
            try {
              await api(`/api/vps/${id}/convert-key`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
              setMsg('Password replaced with a key')
            } catch (ex) { setErr((ex as Error).message) }
          }}>{t('passwordToKey')}</button>
          {id && !readOnly && <DisablePasswordButton id={id} />}
          <Link className="btn secondary" to={`/vps/${id}/edit`}>{t('edit')}</Link>
          <button className="btn secondary" disabled={readOnly} onClick={async () => {
            if (!confirm(t('confirmSoftDelete').replace('{name}', v.name))) return
            try {
              await api(`/api/vps/${id}`, { method: 'DELETE' })
              nav('/vps')
            } catch (ex) { setErr((ex as Error).message) }
          }}>{t('delete')}</button>
        </div>
      </div>
      {readOnly && (
        <p className="warn text-sm mb-3">{t('readOnlyDetailWarn').replace('{mode}', v.op_mode)}</p>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        <div className="card">
          <p className="text-sm">
            Status:{' '}
            <span className={`badge ${/online|ok|healthy/i.test(v.status || '') ? 'ok' : /off|fail|error/i.test(v.status || '') ? 'err' : ''}`}>
              {v.status}
            </span>
          </p>
          <p className="text-sm muted mt-1">Env: {v.environment} · Mode: {v.op_mode}</p>
          <p className="text-sm mt-1">
            {t('lastScan')}: {v.last_scan_at ? new Date(v.last_scan_at).toLocaleString() : t('neverScanned')}
            {' · '}Connect: {v.last_connect_at ? new Date(v.last_connect_at).toLocaleString() : '—'}
          </p>
          <p className="text-sm mt-1">TCP: {v.tcp_reachable == null ? '—' : v.tcp_reachable ? 'ok' : 'fail'}
            {v.tcp_checked_at ? ` @ ${new Date(v.tcp_checked_at).toLocaleString()}` : ''}
            {' · '}HTTP probe: {v.http_probe_enabled ? (v.http_probe_healthy ? 'ok' : 'fail') : 'disabled'}
            {v.http_probe_url ? ` · ${v.http_probe_url}` : ''}
          </p>
          {(v.http_probe_last_at || v.http_probe_last_error) && (
            <p className="muted text-xs mt-1">
              Last probe: {v.http_probe_last_at ? new Date(v.http_probe_last_at).toLocaleString() : '—'}
              {v.http_probe_last_error ? ` · ${v.http_probe_last_error}` : ''}
            </p>
          )}
          <MaintenanceStatusBadge id={String(v.id)} />
          <p className="muted text-sm mt-2">Host key: {v.host_key_fp || 'unset'}</p>
          {v.host_key_pending && <p className="warn text-sm">Pending: {v.host_key_pending}</p>}
          {(v.host_key_fp || v.host_key_pending) && (
            <button className="btn secondary mt-2 mr-2" onClick={async () => {
              if (!confirm(t('confirmClearHostKey'))) return
              try {
                await api(`/api/vps/${id}/hostkey/clear`, { method: 'POST', body: JSON.stringify({ confirm: true }) })
                q.invalidateQueries({ queryKey: ['vps', id] })
                setMsg('Host key cleared')
              } catch (ex) { setErr((ex as Error).message) }
            }}>{t('clearHostKey')}</button>
          )}
          <div className="flex flex-wrap gap-2 mt-2">
            {(['ssh_password', 'ssh_private_key', 'key_passphrase', 'sudo_password'] as const).map((kind) => (
              <button key={kind} className="btn secondary" onClick={async () => {
                try {
                  const token = await unlockViewToken()
                  const r = await api<{ value: string }>(`/api/vps/${id}/reveal/${kind}`, {
                    method: 'POST', headers: { 'X-View-Token': token },
                  })
                  setMsg(`${kind}: ${r.value}`)
                } catch (ex) {
                  const msg = formatApiError(ex)
                  setErr(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
                }
              }}>{t('reveal')} {kind.replace(/_/g, ' ')}</button>
            ))}
          </div>
          {id && !readOnly && <CredsEditor id={id} onDone={(m) => { setMsg(m); setErr('') }} onErr={setErr} />}
          <div className="mt-3 border-t border-[var(--border)] pt-3 text-sm">
            <h3 className="mb-1">{t('billing')}</h3>
            <p className="muted text-xs">
              {[
                v.expires_at ? `exp ${v.expires_at}` : '',
                v.monthly_cost != null ? `${v.currency || ''} ${v.monthly_cost}/mo` : '',
                v.purchase_price != null ? `buy ${v.purchase_price}` : '',
                v.purchase_date || '',
                v.server_type || '',
                v.cpu_cores != null ? `${v.cpu_cores}c` : '',
                v.ram_gb != null ? `${v.ram_gb}G` : '',
                v.disk_gb != null ? `${v.disk_gb}G disk` : '',
                v.bandwidth || '',
                v.ipv4 || '',
                v.ipv6 || '',
                v.panel_type ? `panel ${v.panel_type}` : '',
                v.panel_username ? `user ${v.panel_username}` : '',
              ].filter(Boolean).join(' · ') || '—'}
            </p>
            {v.panel_url && <p className="text-xs mt-1 truncate"><a href={v.panel_url} target="_blank" rel="noreferrer">{v.panel_url}</a></p>}
          </div>
        </div>
        <div className="card">
          {pendingFP && (
            <div className="mb-3">
              <p className="mb-2">{t('confirmNewHostKey')}</p>
              <code className="text-xs break-all block mb-2">{pendingFP}</code>
              <button className="btn" onClick={confirmHK}>{t('confirmFingerprint')}</button>
            </div>
          )}
          {msg && <pre className="text-xs whitespace-pre-wrap">{msg}</pre>}
          {err && <p className="error">{err}</p>}
        </div>
      </div>
      {id && <MetricsHistory id={id} refresh={scanTick} />}
      {id && <ScanDiff id={id} refresh={scanTick} />}
      {id && <ChangeSnapshots id={id} />}
      {id && <CheckupPanel id={id} refresh={scanTick} opMode={v.op_mode} onScanned={() => { setScanTick((n) => n + 1); q.invalidateQueries({ queryKey: ['vps', id] }) }} />}
      {id && <ExpectationsPanel id={id} />}
      {id && <div id="host-ops"><HostOps id={id} refresh={scanTick} opMode={v.op_mode} /></div>}
      {id && <SFTPGate id={id} />}
      {id && <WebSSHGate id={id} />}
    </Shell>
  )
}

function CredsEditor({ id, onDone, onErr }: { id: string; onDone: (m: string) => void; onErr: (m: string) => void }) {
  const [password, setPassword] = useState('')
  const [privateKey, setPrivateKey] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [sudoPass, setSudoPass] = useState('')
  const [open, setOpen] = useState(false)
  if (!open) {
    return <button className="btn secondary mt-2 ml-2" onClick={() => setOpen(true)}>{t('updateCredentials')}</button>
  }
  return (
    <div className="mt-3 border-t border-[var(--border)] pt-3">
      <p className="text-sm mb-2">{t('updateCredsHint')}</p>
      <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <div className="field"><label>{t('privateKeyPem')}</label><textarea rows={3} value={privateKey} onChange={(e) => setPrivateKey(e.target.value)} /></div>
      <div className="field"><label>{t('keyPassphrase')}</label><input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} /></div>
      <div className="field"><label>{t('sudoPassword')}</label><input type="password" value={sudoPass} onChange={(e) => setSudoPass(e.target.value)} /></div>
      <div className="flex gap-2">
        <button className="btn" onClick={async () => {
          try {
            await api(`/api/vps/${id}/credentials`, {
              method: 'POST',
              body: JSON.stringify({
                password: password || undefined,
                private_key: privateKey || undefined,
                passphrase: passphrase || undefined,
                sudo_password: sudoPass || undefined,
              }),
            })
            setPassword(''); setPrivateKey(''); setPassphrase(''); setSudoPass('')
            setOpen(false)
            onDone(t('credsUpdated'))
          } catch (ex) { onErr((ex as Error).message) }
        }}>{t('saveCredentials')}</button>
        <button className="btn secondary" onClick={() => setOpen(false)}>{t('cancel')}</button>
      </div>
    </div>
  )
}

function WebSSHGate({ id }: { id: string }) {
  const me = useMe()
  const feat = useQuery({ queryKey: ['features'], queryFn: () => api<{ webssh_enabled: boolean; sftp_enabled: boolean }>('/api/settings/features') })
  if (feat.isLoading) return null
  if (!feat.data?.webssh_enabled) {
    return (
      <div className="card mt-4">
        <h3 className="mb-1">WebSSH</h3>
        <p className="muted text-sm">{t('featureDisabled')} — {t('featureConfigHint')}</p>
      </div>
    )
  }
  if (me.data?.vault !== 'unlocked') {
    return (
      <div className="card mt-4">
        <h3 className="mb-1">WebSSH</h3>
        <p className="warn text-sm mb-2">{t('vaultLockedHint')}</p>
        <Link className="btn secondary" to="/vault">{t('unlockVault')}</Link>
      </div>
    )
  }
  return <Suspense fallback={<div className="muted text-sm">{t("loading")}</div>}><LazyWebSSH id={id} enabled /></Suspense>
}

function SFTPGate({ id }: { id: string }) {
  const me = useMe()
  const feat = useQuery({ queryKey: ['features'], queryFn: () => api<{ sftp_enabled: boolean }>('/api/settings/features') })
  if (feat.isLoading) return null
  if (!feat.data?.sftp_enabled) {
    return (
      <div className="card mt-4">
        <h3 className="mb-1">SFTP</h3>
        <p className="muted text-sm">{t('featureDisabled')} — {t('featureConfigHint')}</p>
      </div>
    )
  }
  if (me.data?.vault !== 'unlocked') {
    return (
      <div className="card mt-4">
        <h3 className="mb-1">SFTP</h3>
        <p className="warn text-sm mb-2">{t('vaultLockedHint')}</p>
        <Link className="btn secondary" to="/vault">{t('unlockVault')}</Link>
      </div>
    )
  }
  return <Suspense fallback={<div className="muted text-sm">{t("loading")}</div>}><LazySFTPBrowser id={id} /></Suspense>
}

export function VPSEdit() {
  const { id } = useParams()
  const vps = useQuery({ queryKey: ['vps', id], queryFn: () => api<VPS>(`/api/vps/${id}`) })
  if (!vps.data) return <Shell><p className="muted">{t('loading')}</p></Shell>
  return <Shell><h2 className="text-xl mb-3">{t('edit')} {vps.data.name}</h2><VPSForm initial={vps.data} /></Shell>
}
