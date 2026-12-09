import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiUrl } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'
import { useMe } from '../lib/useMe'

export function AlertsPage() {
  const initialOpen = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('open') === '1'
  const [kindFilter, setKindFilter] = useState('')
  const [openOnly, setOpenOnly] = useState(initialOpen)
  const list = useQuery({
    queryKey: ['alerts', openOnly],
    queryFn: () => api<{
      id: number; kind: string; severity: string; message: string; created_at: string
      acknowledged?: boolean; vps_id?: number; target_kind?: string
    }[]>(`/api/alerts?limit=100${openOnly ? '&acknowledged=0' : ''}`),
  })
  const rows = (list.data ?? []).filter((a) => !kindFilter || a.kind === kindFilter)
  const kinds = useMemo(() => [...new Set((list.data ?? []).map((a) => a.kind))].sort(), [list.data])
  const open = rows.filter((a) => !a.acknowledged).length
  const targetLink = (a: { kind: string; vps_id?: number; target_kind?: string; message: string }) => {
    if (a.kind === 'login_failed' || a.kind === 'login_locked') {
      return <Link to="/settings#locks">{t('locks')}</Link>
    }
    if (a.kind === 'task_failed') {
      const m = a.message.match(/task\s+([0-9a-f-]{8,})/i)
      if (m) return <Link to={`/tasks/${m[1]}`}>{m[1].slice(0, 8)}</Link>
    }
    if (!a.vps_id) return '—'
    if (a.target_kind === 'website' || a.kind === 'website_expiry' || (a.kind === 'http_probe' && a.target_kind === 'website')) {
      return <Link to={`/websites?highlight=${a.vps_id}`}>site #{a.vps_id}</Link>
    }
    if (a.kind === 'expectation_gap') {
      return <Link to={`/vps/${a.vps_id}#expectations`}>#{a.vps_id}</Link>
    }
    if (a.kind === 'host_key_changed' || a.kind === 'cert_expiring' || a.kind === 'security_updates' || a.kind === 'need_reboot') {
      return <Link to={`/vps/${a.vps_id}#host-ops`}>#{a.vps_id}</Link>
    }
    if (a.kind === 'http_probe') {
      return <Link to={`/vps/${a.vps_id}`}>#{a.vps_id}</Link>
    }
    return <Link to={`/vps/${a.vps_id}`}>#{a.vps_id}</Link>
  }
  const sevBadge = (s: string) => {
    if (/crit|error|high/i.test(s)) return 'err'
    if (/warn|med/i.test(s)) return 'warn'
    return ''
  }
  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('alerts')}</h2>
        <select className="field" style={{ width: 180 }} value={kindFilter} onChange={(e) => setKindFilter(e.target.value)}>
          <option value="">{t('filterAll')}</option>
          {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <label className="btn secondary">
          <input type="checkbox" className="mr-1" checked={openOnly} onChange={(e) => {
            const v = e.target.checked
            setOpenOnly(v)
            const sp = new URLSearchParams(window.location.search)
            if (v) sp.set('open', '1'); else sp.delete('open')
            const qstr = sp.toString()
            window.history.replaceState(null, '', qstr ? `/alerts?${qstr}` : '/alerts')
          }} />
          {t('openOnly')}
        </label>
        {open > 0 && (
          <button className="btn secondary" onClick={async () => {
            await api('/api/alerts/ack-all', { method: 'POST' })
            list.refetch()
          }}>{t('ackAll')} ({open})</button>
        )}
      </div>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('when')}</th><th>{t('severity')}</th><th>{t('kind')}</th><th>{t('target')}</th><th>{t('message')}</th><th></th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={!a.acknowledged ? 'row-highlight' : undefined}>
                <td className="text-xs muted">{new Date(a.created_at).toLocaleString()}</td>
                <td><span className={`badge ${sevBadge(a.severity)}`}>{a.severity}</span></td>
                <td className="text-sm">{a.kind}</td>
                <td>{targetLink(a)}</td>
                <td className="text-sm">{a.message}</td>
                <td>{a.acknowledged ? <span className="badge ok">{t('acked')}</span> : <button className="btn secondary" onClick={async () => { await api(`/api/alerts/${a.id}/ack`, { method: 'POST' }); list.refetch() }}>{t('ack')}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="muted text-sm p-3">{t('emptyList')}</p>}
      </div>
    </Shell>
  )
}

export function BackupsPage() {
  const list = useQuery({
    queryKey: ['backups'],
    queryFn: () => api<{
      id: number; name: string; path: string; kind?: string; sha256?: string
      encrypted?: boolean; created_at: string; vps_id?: number
    }[]>('/api/backups'),
  })
  const [msg, setMsg] = useState('')
  const run = async () => {
    try {
      const b = await api<{ name: string }>('/api/backup/panel', { method: 'POST' })
      setMsg(`Created ${b.name}`)
      list.refetch()
    } catch (ex) { setMsg((ex as Error).message) }
  }
  const restore = async (id: number, name: string) => {
    if (!confirm(`Restore panel DB from ${name}? Writes vpshub.db.restored. Stop panel, then: vpshub restore-db -yes`)) return
    try {
      const r = await api<{ note?: string }>('/api/backup/restore', {
        method: 'POST', body: JSON.stringify({ id, confirm: true }),
      })
      setMsg((r.note || 'Wrote vpshub.db.restored') + ' — stop panel → vpshub restore-db -yes → start')
    } catch (ex) { setMsg((ex as Error).message) }
  }
  const remove = async (id: number, name: string) => {
    if (!confirm(t('confirmDeleteBackup').replace('{name}', name))) return
    try {
      await api(`/api/backups/${id}`, { method: 'DELETE', body: JSON.stringify({ confirm: true }) })
      setMsg(`Deleted ${name}`)
      list.refetch()
    } catch (ex) { setMsg((ex as Error).message) }
  }
  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('backups')}</h2>
        <button className="btn" onClick={run}>{t('createBackup')}</button>
      </div>
      {msg && <p className="muted mb-2 text-sm">{msg}</p>}
      <p className="muted text-sm mb-3">Newest 7 encrypted panel backups are kept. Restore writes vpshub.db.restored; stop the panel and run <code>vpshub restore-db -yes</code> to swap.</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>Name</th><th>Kind</th><th>VPS</th><th>SHA256</th><th>Created</th><th></th></tr></thead>
          <tbody>
            {(list.data ?? []).map((b) => (
              <tr key={b.id}>
                <td>
                  {b.name}
                  {b.encrypted ? <span className="badge ok ml-1">enc</span> : null}
                </td>
                <td className="muted text-xs">{b.kind || '—'}</td>
                <td className="muted text-xs">
                  {b.vps_id ? <Link to={`/vps/${b.vps_id}`}>#{b.vps_id}</Link> : '—'}
                </td>
                <td className="muted text-xs">{b.sha256 ? <code>{b.sha256.slice(0, 12)}</code> : '—'}</td>
                <td className="text-xs muted">{new Date(b.created_at).toLocaleString()}</td>
                <td className="flex flex-wrap gap-1">
                  <button className="btn secondary" onClick={async () => {
                    const res = await fetch(apiUrl(`/api/backups/${b.id}/download`), { credentials: 'include' })
                    if (!res.ok) { setMsg('download failed'); return }
                    const blob = await res.blob()
                    const url = URL.createObjectURL(blob)
                    const a = document.createElement('a')
                    a.href = url
                    a.download = b.name
                    a.click()
                    URL.revokeObjectURL(url)
                  }}>{t('download')}</button>
                  <button className="btn secondary" onClick={() => restore(b.id, b.name)}>{t('restore')}</button>
                  <button className="btn secondary" onClick={() => remove(b.id, b.name)}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  )
}

export function SettingsPage() {
  type Tok = { id: number; name: string; scopes: string; expires_at?: string; revoked_at?: string; created_at: string }
  const feat = useQuery({
    queryKey: ['features'],
    queryFn: () => api<{
      webssh_enabled: boolean; sftp_enabled: boolean
      ssh_max_per_host?: number; ssh_max_output?: number
      task_max_conc?: number; task_prod_conc?: number; listen?: string
      ip_whitelist_on?: boolean; ip_whitelist_n?: number
      alert_webhook?: boolean; alert_telegram?: boolean; alert_smtp?: boolean
      vault_lock_ttl?: string
      version?: string
      ai_enabled?: boolean
    }>('/api/settings/features'),
  })
  const vp = useQuery({ queryKey: ['viewpw'], queryFn: () => api<{ configured: boolean }>('/api/view-password/status') })
  const tokens = useQuery({ queryKey: ['tokens'], queryFn: () => api<Tok[]>('/api/tokens') })
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api<{ id: string; ip: string; user_agent: string; created_at: string; expires_at: string; current?: boolean }[]>('/api/sessions'),
  })
  const locks = useQuery({
    queryKey: ['locks'],
    queryFn: () => api<{
      locks: { key: string; until: string; reason?: string }[]
      recent_attempts: { id: number; username: string; ip: string; success: boolean; created_at: string }[]
    }>('/api/locks'),
  })
  const [oldP, setOldP] = useState('')
  const [newP, setNewP] = useState('')
  const [loginOld, setLoginOld] = useState('')
  const [loginNew, setLoginNew] = useState('')
  const [tokenName, setTokenName] = useState('ci')
  const [tokenHours, setTokenHours] = useState('')
  const [tokenFull, setTokenFull] = useState(false)
  const [tokenScopes, setTokenScopes] = useState<string[]>(['read'])
  const [token, setToken] = useState('')
  const [viewPw, setViewPw] = useState('')
  const [totpURL, setTotpURL] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [msg, setMsg] = useState('')
  const me = useMe()
  useEffect(() => {
    if (window.location.hash === '#locks') {
      document.getElementById('locks')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])
  const rotate = async () => {
    try {
      const r = await api<{ recovery_key: string }>('/api/vault/rotate', {
        method: 'POST', body: JSON.stringify({ old_password: oldP, new_password: newP }),
      })
      setMsg('Rotated. New recovery key: ' + r.recovery_key)
    } catch (ex) { setMsg((ex as Error).message) }
  }
  const changeLoginPassword = async () => {
    try {
      await api('/api/password', { method: 'POST', body: JSON.stringify({ old_password: loginOld, new_password: loginNew }) })
      setLoginOld(''); setLoginNew('')
      setMsg(t('passwordUpdated'))
    } catch (ex) { setMsg((ex as Error).message) }
  }
  const createTok = async () => {
    try {
      const scopes = tokenFull ? ['*'] : tokenScopes
      if (!scopes.length) { setMsg('Select at least one scope'); return }
      const body: { name: string; expires_in_hours?: number; scopes?: string } = {
        name: tokenName,
        scopes: JSON.stringify(scopes),
      }
      const h = parseInt(tokenHours, 10)
      if (h > 0) body.expires_in_hours = h
      const r = await api<{ token: string }>('/api/tokens', { method: 'POST', body: JSON.stringify(body) })
      setToken(r.token)
      tokens.refetch()
    } catch (ex) { setMsg((ex as Error).message) }
  }
  const toggleScope = (s: string) => {
    setTokenFull(false)
    setTokenScopes((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s])
  }
  const parseScopes = (raw: string) => {
    try {
      const arr = JSON.parse(raw || '[]') as string[]
      return Array.isArray(arr) ? arr : []
    } catch { return [raw] }
  }
  const setupViewPw = async () => {
    try {
      await api('/api/view-password/setup', { method: 'POST', body: JSON.stringify({ password: viewPw, password_confirm: viewPw }) })
      setMsg('View password configured')
      vp.refetch()
    } catch (ex) { setMsg((ex as Error).message) }
  }
  return (
    <Shell>
      <h2 className="text-xl mb-3">{t('settings')}</h2>
      {msg && <p className="muted mb-3 text-sm break-all">{msg}</p>}
      <div className="settings-stack">
      <div className="card">
        <h3 className="form-section-title">{t('runtime')}</h3>
        <dl className="settings-kv">
          <dt>{t('version')}</dt><dd>{feat.data?.version ?? 'dev'} · {feat.data?.listen ?? '—'}</dd>
          <dt>AI</dt><dd>{feat.data?.ai_enabled ? <span className="badge ok">advise only</span> : <span className="muted text-sm">{t('aiDisabled')}</span>}</dd>
          <dt>WebSSH</dt><dd>{feat.data?.webssh_enabled ? <span className="badge ok">on</span> : <span className="badge">off</span>}</dd>
          <dt>SFTP</dt><dd>{feat.data?.sftp_enabled ? <span className="badge ok">on</span> : <span className="badge">off</span>}</dd>
          <dt>IP whitelist</dt><dd>{feat.data?.ip_whitelist_on ? `on (${feat.data.ip_whitelist_n})` : 'off'}</dd>
          <dt>Alerts</dt><dd className="text-sm">webhook {feat.data?.alert_webhook ? 'on' : 'off'} · telegram {feat.data?.alert_telegram ? 'on' : 'off'} · smtp {feat.data?.alert_smtp ? 'on' : 'off'}</dd>
          <dt>{t('vault')}</dt><dd>{feat.data?.vault_lock_ttl ?? '—'} · <span className={`badge ${me.data?.vault === 'unlocked' ? 'ok' : 'warn'}`}>{me.data?.vault ?? '—'}</span></dd>
          <dt>{t('viewPassword')}</dt><dd>{vp.data?.configured ? <span className="badge ok">configured</span> : <span className="badge warn">not set</span>} · <Link to="/vault">{t('vault')}</Link></dd>
          <dt>Limits</dt><dd className="muted text-sm">SSH max/host={feat.data?.ssh_max_per_host ?? '—'} · output {feat.data?.ssh_max_output ? Math.round(feat.data.ssh_max_output / 1024) + 'KB' : '—'} · task conc {feat.data?.task_max_conc ?? '—'}/{feat.data?.task_prod_conc ?? '—'}</dd>
          <dt>{t('opsDoc')}</dt><dd className="text-sm"><code>docs/ops-zh.md</code> · <code>/healthz</code></dd>
        </dl>
        <p className="muted text-xs mt-2">{t('featureConfigHint')}</p>
        <div className="settings-actions">
          <button className="btn secondary" onClick={() => api('/api/probes/run', { method: 'POST' }).then(() => setMsg('probes started'))}>Run probes now</button>
          <button className="btn secondary" onClick={() => api('/api/alerts/test/smtp', { method: 'POST' }).then(() => setMsg('smtp test sent')).catch((ex) => setMsg((ex as Error).message))}>SMTP test</button>
          <button className="btn secondary" onClick={() => api('/api/alerts/test/webhook', { method: 'POST' }).then(() => setMsg('webhook test sent')).catch((ex) => setMsg((ex as Error).message))}>Webhook test</button>
          <button className="btn secondary" onClick={() => api('/api/alerts/test/telegram', { method: 'POST' }).then(() => setMsg('telegram test sent')).catch((ex) => setMsg((ex as Error).message))}>Telegram test</button>
          <button className="btn secondary" onClick={async () => {
            if (!confirm('Revoke all sessions? You will need to log in again on every browser.')) return
            try {
              await api('/api/sessions/revoke-all', { method: 'POST' })
              setMsg('All sessions revoked')
              location.href = '/login'
            } catch (ex) { setMsg((ex as Error).message) }
          }}>Revoke all sessions</button>
        </div>
      </div>
      <div className="card">
        <h3 className="form-section-title">{t('activeSessions')}</h3>
        <table className="table">
          <thead><tr><th>IP</th><th>Created</th><th>UA</th><th></th></tr></thead>
          <tbody>
            {(sessions.data ?? []).map((s) => (
              <tr key={s.id}>
                <td>{s.ip || '—'}{s.current ? ' (this)' : ''}</td>
                <td className="text-xs muted">{new Date(s.created_at).toLocaleString()}</td>
                <td className="text-xs muted truncate max-w-xs">{s.user_agent || '—'}</td>
                <td>
                  <button className="btn secondary" onClick={async () => {
                    const r = await api<{ self?: boolean }>(`/api/sessions/${s.id}`, { method: 'DELETE' })
                    if (r.self) { location.href = '/login'; return }
                    sessions.refetch()
                  }}>Revoke</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!sessions.data?.length && <p className="muted text-sm">No sessions</p>}
      </div>
      <div className="card" id="locks">
        <div className="flex flex-wrap gap-2 items-center mb-2">
          <h3 className="form-section-title flex-1 !mb-0">{t('locks')}</h3>
          {(locks.data?.locks?.length ?? 0) > 0 && (
            <button className="btn secondary" onClick={async () => {
              if (!confirm('Clear all login locks?')) return
              try {
                const r = await api<{ cleared: number }>('/api/locks/clear-all', { method: 'POST', body: JSON.stringify({ confirm: true }) })
                locks.refetch()
                setMsg(`Cleared ${r.cleared} locks`)
              } catch (ex) { setMsg((ex as Error).message) }
            }}>{t('clearAllLocks')}</button>
          )}
        </div>
        <p className="muted text-sm mb-2">Active account/IP locks from failed logins. Clear to allow retry immediately.</p>
        <table className="table">
          <thead><tr><th>Key</th><th>Until</th><th>Reason</th><th></th></tr></thead>
          <tbody>
            {(locks.data?.locks ?? []).map((l) => (
              <tr key={l.key}>
                <td><code>{l.key}</code></td>
                <td className="text-xs">{new Date(l.until).toLocaleString()}</td>
                <td className="text-xs muted">{l.reason || '—'}</td>
                <td>
                  <button className="btn secondary" onClick={async () => {
                    await api('/api/locks/clear', { method: 'POST', body: JSON.stringify({ key: l.key }) })
                    locks.refetch()
                    setMsg('Lock cleared: ' + l.key)
                  }}>Clear</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!locks.data?.locks?.length && <p className="muted text-sm mb-3">No active locks</p>}
        <h4 className="text-sm mb-1 mt-3">{t('recentAttempts')}</h4>
        <table className="table">
          <thead><tr><th>User</th><th>IP</th><th>OK</th><th>When</th></tr></thead>
          <tbody>
            {(locks.data?.recent_attempts ?? []).slice(0, 15).map((a) => (
              <tr key={a.id}>
                <td>{a.username}</td>
                <td className="text-xs">{a.ip}</td>
                <td>{a.success ? <span className="badge ok">yes</span> : <span className="badge err">no</span>}</td>
                <td className="text-xs muted">{new Date(a.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h3 className="form-section-title">{t('loginPassword')}</h3>
        <p className="muted text-sm mb-2">{t('changePasswordHint')}</p>
        <div className="field"><label>{t('currentPassword')}</label><input type="password" value={loginOld} onChange={(e) => setLoginOld(e.target.value)} /></div>
        <div className="field"><label>{t('newPassword')}</label><input type="password" value={loginNew} onChange={(e) => setLoginNew(e.target.value)} minLength={8} /></div>
        <button className="btn" onClick={changeLoginPassword} disabled={!loginOld || loginNew.length < 8}>{t('changePassword')}</button>
      </div>
      <div className="card">
        <h3 className="form-section-title">{t('viewPassword')}</h3>
        <p className="muted text-sm mb-2">Independent from login/vault. Required to reveal saved secrets. 5 failures wipe credential copies.</p>
        <div className="field"><label>{t('password')}</label><input type="password" value={viewPw} onChange={(e) => setViewPw(e.target.value)} /></div>
        <button className="btn" onClick={setupViewPw}>Setup / update</button>
      </div>
      <div className="card">
        <h3 className="form-section-title">TOTP</h3>
        <p className="muted text-sm mb-2">Status: {me.data?.totp_enabled ? <span className="badge ok">enabled</span> : <span className="badge warn">pending</span>}</p>
        <button className="btn secondary" onClick={async () => {
          try {
            const r = await api<{ totp_url: string; enabled: boolean }>('/api/totp/setup')
            setTotpURL(r.totp_url)
            setMsg(r.enabled ? 'TOTP already enabled — URL shown for re-scan if needed' : 'Scan URL then confirm code')
          } catch (ex) { setMsg((ex as Error).message) }
        }}>Show TOTP setup URL</button>
        {totpURL && <p className="text-xs break-all mt-2"><code>{totpURL}</code></p>}
        <div className="field mt-2"><label>Confirm code</label>
          <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6 digits" /></div>
        <button className="btn" onClick={async () => {
          try {
            await api('/api/totp/enable', { method: 'POST', body: JSON.stringify({ code: totpCode }) })
            setMsg('TOTP enabled')
            setTotpCode('')
            me.refetch()
          } catch (ex) { setMsg((ex as Error).message) }
        }}>Enable / confirm TOTP</button>
      </div>
      <div className="card">
        <h3 className="form-section-title">{t('rotateMaster')}</h3>
        <div className="field"><label>Old</label><input type="password" value={oldP} onChange={(e) => setOldP(e.target.value)} /></div>
        <div className="field"><label>New</label><input type="password" value={newP} onChange={(e) => setNewP(e.target.value)} /></div>
        <button className="btn" onClick={rotate}>Rotate</button>
      </div>
      <div className="card">
        <h3 className="form-section-title">{t('tokens')}</h3>
        <p className="muted text-sm mb-2">Bearer token for automation. Combine read/write/admin, or full (*). Hash stored; plaintext shown once.</p>
        <ul className="muted text-xs mb-3 list-disc pl-5 space-y-0.5">
          <li>read — GET APIs (list VPS, tasks, metrics, audit…)</li>
          <li>write — create/update mutations (tasks, VPS, scripts, backups…)</li>
          <li>admin — vault, tokens, sessions, password, locks</li>
          <li>* — full access (all of the above)</li>
        </ul>
        <div className="field"><label>Name</label><input value={tokenName} onChange={(e) => setTokenName(e.target.value)} /></div>
        <div className="field">
          <label>Scopes</label>
          <label className="flex items-center gap-2 text-sm mb-1">
            <input type="checkbox" checked={tokenFull} onChange={(e) => {
              setTokenFull(e.target.checked)
              if (e.target.checked) setTokenScopes([])
            }} /> * (full)
          </label>
          {(['read', 'write', 'admin'] as const).map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm mb-1">
              <input type="checkbox" disabled={tokenFull} checked={!tokenFull && tokenScopes.includes(s)} onChange={() => toggleScope(s)} /> {s}
            </label>
          ))}
        </div>
        <div className="field"><label>Expires in hours (optional)</label><input value={tokenHours} onChange={(e) => setTokenHours(e.target.value)} placeholder="blank = never" /></div>
        <button className="btn" onClick={createTok}>Create</button>
        {token && (
          <p className="mt-2 text-sm flex flex-wrap gap-2 items-center">
            Token (copy now): <code className="break-all">{token}</code>
            <button type="button" className="btn secondary" onClick={() => navigator.clipboard?.writeText(token).then(() => setMsg('Token copied')).catch(() => {})}>Copy</button>
          </p>
        )}
        <table className="table mt-3">
          <thead><tr><th>Name</th><th>Scopes</th><th>Created</th><th>Expires</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {(tokens.data ?? []).map((tok) => (
              <tr key={tok.id}>
                <td>{tok.name}</td>
                <td className="text-xs flex flex-wrap gap-1">
                  {parseScopes(tok.scopes).map((s) => <span key={s} className="badge">{s}</span>)}
                </td>
                <td className="text-xs">{tok.created_at}</td>
                <td className="text-xs">{tok.expires_at ?? '—'}</td>
                <td>{tok.revoked_at ? <span className="badge err">revoked</span> : <span className="badge ok">active</span>}</td>
                <td>{!tok.revoked_at && (
                  <button className="btn secondary" onClick={async () => {
                    await api(`/api/tokens/${tok.id}`, { method: 'DELETE' })
                    tokens.refetch()
                  }}>Revoke</button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {msg && <p className="muted text-sm mt-2">{msg}</p>}
      </div>
      </div>
    </Shell>
  )
}
