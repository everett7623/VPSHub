import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiUrl, formatApiError, unlockViewToken } from '../api'
import type { Provider, VPS, Website } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

export function ProvidersPage() {
  const list = useQuery({ queryKey: ['providers'], queryFn: () => api<Provider[]>('/api/providers') })
  const [name, setName] = useState('')
  const [website, setWebsite] = useState('')
  const [contact, setContact] = useState('')
  const [privateNotes, setPrivateNotes] = useState('')
  const [msg, setMsg] = useState('')
  const create = async () => {
    await api('/api/providers', {
      method: 'POST',
      body: JSON.stringify({ name, website, contact, private_notes: privateNotes || undefined }),
    })
    setName(''); setWebsite(''); setContact(''); setPrivateNotes(''); list.refetch()
  }
  const reveal = async (id: number) => {
    try {
      const token = await unlockViewToken()
      const notes = await api<{ private_notes: string }>(`/api/providers/${id}/reveal-notes`, {
        method: 'POST', headers: { 'X-View-Token': token },
      })
      setMsg(notes.private_notes || '(empty)')
    } catch (ex) {
      const msg = formatApiError(ex)
      setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
    }
  }
  const putProvider = async (p: Provider, patch: Partial<Provider> & { private_notes?: string }) => {
    await api(`/api/providers/${p.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: patch.name ?? p.name,
        website: patch.website ?? p.website ?? '',
        contact: patch.contact ?? p.contact ?? '',
        notes: patch.notes ?? p.notes ?? '',
        private_notes: patch.private_notes,
      }),
    })
    list.refetch()
  }
  return (
    <Shell>
      <h2 className="text-xl mb-3">{t('providers')}</h2>
      <div className="card mb-4">
        <h3 className="form-section-title">{t('newProvider')}</h3>
        <div className="grid md:grid-cols-2 gap-2 items-end">
          <div className="field !mb-0"><label>{t('name')}</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('website')}</label><input value={website} onChange={(e) => setWebsite(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('contact')}</label><input value={contact} onChange={(e) => setContact(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('privateNotes')}</label><input value={privateNotes} onChange={(e) => setPrivateNotes(e.target.value)} placeholder={t('encryptedAtRest')} /></div>
        </div>
        <div className="settings-actions">
          <button className="btn" onClick={create}>{t('create')}</button>
        </div>
      </div>
      {msg && <p className="muted mb-2 text-sm break-all">{msg}</p>}
      <p className="stat-section-label">{t('catalog')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('website')}</th><th>{t('contact')}</th><th>{t('servers')}</th><th></th></tr></thead>
          <tbody>
            {(list.data ?? []).map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name}
                  {p.has_private_notes ? <span className="badge warn ml-1">{t('privateBadge')}</span> : null}
                  {p.notes ? <div className="muted text-xs truncate max-w-[12rem]">{p.notes}</div> : null}
                </td>
                <td className="muted text-sm">{p.website || '—'}</td>
                <td className="muted text-sm">{p.contact || '—'}</td>
                <td className="font-variant-numeric tabular-nums">
                  {(p.server_count ?? 0) > 0
                    ? <Link to={`/vps?provider_id=${p.id}`}>{p.server_count}</Link>
                    : <span className="muted">0</span>}
                </td>
                <td className="flex flex-wrap gap-1">
                  {p.has_private_notes && <button className="btn secondary" onClick={() => reveal(p.id)}>{t('reveal')}</button>}
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('name'), p.name)
                    if (next == null || !next.trim()) return
                    await putProvider(p, { name: next.trim() })
                  }}>{t('name')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('website'), p.website || '')
                    if (next == null) return
                    await putProvider(p, { website: next })
                  }}>{t('siteShort')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('contact'), p.contact || '')
                    if (next == null) return
                    await putProvider(p, { contact: next })
                  }}>{t('contact')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('notes'), p.notes || '')
                    if (next == null) return
                    await putProvider(p, { notes: next })
                  }}>{t('notes')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('promptPrivateNotes'))
                    if (!next) return
                    try { await putProvider(p, { private_notes: next }) }
                    catch (ex) { setMsg((ex as Error).message) }
                  }}>{t('privateNotes')}</button>
                  <button className="btn secondary" onClick={async () => {
                    if (!confirm(t('confirmDeleteProvider').replace('{name}', p.name))) return
                    await api(`/api/providers/${p.id}`, { method: 'DELETE' })
                    list.refetch()
                  }}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.isLoading && !(list.data ?? []).length && <p className="muted text-sm p-3">{t('emptyProviders')}</p>}
      </div>
    </Shell>
  )
}

export function WebsitesPage() {
  const list = useQuery({ queryKey: ['websites'], queryFn: () => api<Website[]>('/api/websites') })
  const vps = useQuery({ queryKey: ['vps'], queryFn: () => api<VPS[]>('/api/vps') })
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [vpsId, setVpsId] = useState<number | ''>('')
  const [expiry, setExpiry] = useState('')
  const [siteType, setSiteType] = useState('other')
  const [status, setStatus] = useState('active')
  const [panelType, setPanelType] = useState('none')
  const [panelURL, setPanelURL] = useState('')
  const [panelUser, setPanelUser] = useState('')
  const initialFilter = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('filter') || '' : ''
  const [filter, setFilter] = useState(initialFilter)
  const [now] = useState(() => Date.now())
  const highlight = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('highlight') : null
  const create = async () => {
    await api('/api/websites', {
      method: 'POST',
      body: JSON.stringify({
        name, domain, vps_id: vpsId || null, site_type: siteType || 'other', status: status || 'active',
        panel_type: panelType || 'none', panel_url: panelURL || '', panel_username: panelUser || '',
        http_probe_enabled: true, expiry_date: expiry || null,
      }),
    })
    setName(''); setDomain(''); setExpiry(''); setPanelURL(''); setPanelUser(''); list.refetch()
  }
  const rows = (list.data ?? []).filter((w) => {
    if (filter === 'probe_fail') return w.http_probe_enabled && !w.http_probe_healthy
    if (filter === 'expiring') {
      if (!w.expiry_date) return false
      const left = (new Date(w.expiry_date).getTime() - now) / 86400000
      return left >= 0 && left < 30
    }
    if (filter === 'overdue') {
      if (!w.expiry_date) return false
      return (new Date(w.expiry_date).getTime() - now) < 0
    }
    if (filter === 'no_vps') return !w.vps_id
    return true
  })
  useEffect(() => {
    if (!highlight) return
    const el = document.getElementById(`website-${highlight}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight, list.data])
  const siteStatusBadge = (st?: string) => {
    if (st === 'active') return 'ok'
    if (st === 'paused') return 'warn'
    if (st === 'archived') return 'err'
    return ''
  }
  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('websites')}</h2>
        <select className="field" style={{ width: 160 }} value={filter} onChange={(e) => {
          const v = e.target.value
          setFilter(v)
          const sp = new URLSearchParams(window.location.search)
          if (v) sp.set('filter', v); else sp.delete('filter')
          const qstr = sp.toString()
          window.history.replaceState(null, '', apiUrl(qstr ? `/websites?${qstr}` : '/websites'))
        }}>
          <option value="">{t('filterAll')}</option>
          <option value="probe_fail">{t('probeFail')}</option>
          <option value="expiring">{t('expiringSoon')}</option>
          <option value="overdue">{t('overdue')}</option>
          <option value="no_vps">{t('noVps')}</option>
        </select>
      </div>
      <div className="card mb-4">
        <h3 className="form-section-title">{t('newWebsite')}</h3>
        <div className="grid md:grid-cols-4 gap-2 items-end">
          <div className="field !mb-0"><label>{t('name')}</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('domain')}</label><input value={domain} onChange={(e) => setDomain(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('vps')}</label>
            <select value={vpsId} onChange={(e) => setVpsId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">—</option>
              {(vps.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div className="field !mb-0"><label>{t('expiry')}</label><input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('type')}</label>
            <select value={siteType} onChange={(e) => setSiteType(e.target.value)}>
              <option value="other">other</option>
              <option value="blog">blog</option>
              <option value="shop">shop</option>
              <option value="panel">panel</option>
              <option value="api">api</option>
            </select>
          </div>
          <div className="field !mb-0"><label>{t('status')}</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">active</option>
              <option value="paused">paused</option>
              <option value="archived">archived</option>
            </select>
          </div>
          <div className="field !mb-0"><label>{t('panelType')}</label><input value={panelType} onChange={(e) => setPanelType(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('panelUrl')}</label><input value={panelURL} onChange={(e) => setPanelURL(e.target.value)} /></div>
          <div className="field !mb-0"><label>{t('panelUser')}</label><input value={panelUser} onChange={(e) => setPanelUser(e.target.value)} /></div>
        </div>
        <div className="settings-actions">
          <button className="btn" onClick={create}>{t('create')}</button>
        </div>
      </div>
      <p className="stat-section-label">{t('catalog')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('domain')}</th><th>{t('type')}</th><th>{t('vps')}</th><th>{t('probe')}</th><th>{t('when')}</th><th>{t('expiry')}</th><th></th></tr></thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id} id={`website-${w.id}`} className={highlight === String(w.id) ? 'row-highlight' : undefined}>
                <td>{w.name}<div className="mt-0.5"><span className={`badge ${siteStatusBadge(w.status)}`}>{w.status}</span></div></td>
                <td>
                  {w.domain}
                  {w.panel_url ? <div className="muted text-xs truncate max-w-[10rem]">{w.panel_url}</div> : null}
                  {w.panel_username ? <div className="muted text-xs">user: {w.panel_username}</div> : null}
                </td>
                <td className="muted text-xs">{w.site_type}{w.panel_type && w.panel_type !== 'none' ? ` · ${w.panel_type}` : ''}</td>
                <td className="muted">{w.vps_id ? <Link to={`/vps/${w.vps_id}`}>{w.vps_name || w.vps_id}</Link> : '—'}</td>
                <td>
                  <span className={`badge ${w.http_probe_healthy ? 'ok' : w.http_probe_enabled ? 'err' : ''}`}>
                    {w.http_probe_enabled ? (w.http_probe_healthy ? 'ok' : 'fail') : 'off'}
                  </span>
                  {w.http_probe_url && <div className="muted text-xs mt-0.5 truncate max-w-[12rem]" title={w.http_probe_url}>{w.http_probe_url}</div>}
                </td>
                <td className="text-xs muted max-w-[14rem]">
                  {w.http_probe_last_at ? new Date(w.http_probe_last_at).toLocaleString() : '—'}
                  {w.http_probe_last_error && <div className="error truncate" title={w.http_probe_last_error}>{w.http_probe_last_error}</div>}
                </td>
                <td>{w.expiry_date || '—'}</td>
                <td className="flex flex-wrap gap-1">
                  <button className="btn secondary" onClick={async () => {
                    await api(`/api/websites/${w.id}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        ...w,
                        http_probe_enabled: !w.http_probe_enabled,
                      }),
                    })
                    list.refetch()
                  }}>{w.http_probe_enabled ? t('probeOff') : t('probeOn')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const url = prompt(t('promptProbeUrl'), w.http_probe_url || '')
                    if (url == null) return
                    await api(`/api/websites/${w.id}`, {
                      method: 'PUT',
                      body: JSON.stringify({ ...w, http_probe_url: url }),
                    })
                    list.refetch()
                  }}>{t('probeUrl')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(`${t('expiry')} YYYY-MM-DD`, w.expiry_date || '')
                    if (next == null) return
                    await api(`/api/websites/${w.id}`, {
                      method: 'PUT',
                      body: JSON.stringify({ ...w, expiry_date: next || null }),
                    })
                    list.refetch()
                  }}>{t('expiry')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const next = prompt(t('panelUser'), w.panel_username || '')
                    if (next == null) return
                    await api(`/api/websites/${w.id}`, {
                      method: 'PUT',
                      body: JSON.stringify({ ...w, panel_username: next }),
                    })
                    list.refetch()
                  }}>{t('panelUser')}</button>
                  <button className="btn secondary" onClick={async () => {
                    const pw = prompt(t('promptPanelPw'))
                    if (!pw) return
                    try {
                      await api(`/api/websites/${w.id}/password`, { method: 'POST', body: JSON.stringify({ password: pw }) })
                      list.refetch()
                    } catch (ex) { alert((ex as Error).message) }
                  }}>{t('setPanelPw')}</button>
                  <button className="btn secondary" onClick={async () => {
                    try {
                      const token = await unlockViewToken()
                      const r = await api<{ password: string }>(`/api/websites/${w.id}/reveal`, {
                        method: 'POST', headers: { 'X-View-Token': token },
                      })
                      alert(r.password || '(empty)')
                    } catch (ex) {
                      const msg = formatApiError(ex)
                      alert(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
                    }
                  }}>{t('revealPw')}</button>
                  <button className="btn secondary" onClick={async () => {
                    if (!confirm(t('confirmDeleteWebsite').replace('{name}', w.name))) return
                    await api(`/api/websites/${w.id}`, { method: 'DELETE' })
                    list.refetch()
                  }}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.isLoading && rows.length === 0 && <p className="muted text-sm p-3">{t('emptyWebsites')}</p>}
      </div>
    </Shell>
  )
}
