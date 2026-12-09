import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import { errText } from '../lib/opsActions'

export function HostOps({ id, refresh = 0, opMode = 'normal_tasks' }: { id: string; refresh?: number; opMode?: string }) {
  const [payload, setPayload] = useState<Record<string, unknown> | null>(null)
  const [msg, setMsg] = useState('')
  const [logText, setLogText] = useState('')
  const [dir, setDir] = useState('/opt/app')
  const [volume, setVolume] = useState('')
  const [backupPaths, setBackupPaths] = useState<string[]>([])
  const [tplPaths, setTplPaths] = useState<string[]>([])
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restoreStamp, setRestoreStamp] = useState('')
  const [restoreDry, setRestoreDry] = useState(true)
  const [stamps, setStamps] = useState<string[]>([])
  const [now] = useState(() => Date.now())
  const readOnly = opMode === 'readonly_monitor' || opMode === 'no_changes'
  useEffect(() => {
    api<Record<string, unknown>>(`/api/vps/${id}/scan`)
      .then((d) => setPayload(d))
      .catch(() => setPayload(null))
    api<{ paths: string[]; from_templates?: string[] }>(`/api/vps/${id}/config-backup-paths`)
      .then((r) => { setBackupPaths(r.paths ?? []); setTplPaths(r.from_templates ?? []) })
      .catch(() => { setBackupPaths([]); setTplPaths([]) })
  }, [id, refresh])
  useEffect(() => {
    if (!restoreOpen) return
    api<{ stamps: string[] }>(`/api/vps/${id}/config-stamps`)
      .then((r) => {
        setStamps(r.stamps ?? [])
        if (r.stamps?.length) setRestoreStamp((cur) => cur || r.stamps[0])
      })
      .catch(() => setStamps([]))
  }, [id, restoreOpen])
  const confirmImpact = async (lookup: string, action: string, name: string) => {
    try {
      const imp = await api<{ depends_on: string[]; depended_on_by: string[] }>(`/api/services/impact?name=${encodeURIComponent(lookup)}`)
      const deps = (imp.depends_on ?? []).join(', ') || 'none'
      const affect = (imp.depended_on_by ?? []).join(', ') || 'none'
      if ((imp.depends_on?.length || imp.depended_on_by?.length) &&
        !confirm(`${action} ${name}\nDepends on: ${deps}\nMay affect: ${affect}\nContinue?`)) {
        return false
      }
    } catch { /* impact optional */ }
    return true
  }
  const act = async (kind: 'docker' | 'systemd', action: string, name: string, outside = false) => {
    if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
    if (!outside) {
      const lookup = kind === 'docker' ? 'docker' : name.replace(/\.service$/, '')
      if (action === 'restart' || action === 'stop' || action === 'reload') {
        if (!(await confirmImpact(lookup, action, name))) return
      } else if (!confirm(`${action} ${name}?`)) {
        return
      }
    }
    try {
      const t = await api<{ id: string }>(`/api/vps/${id}/${kind}`, {
        method: 'POST',
        body: JSON.stringify({ action, name, confirm: true, confirm_outside_window: outside }),
      })
      setMsg(`task ${t.id}`)
    } catch (ex) {
      const e = ex as Error & { status?: number }
      if (e.status === 409 && !outside && confirm(t('outsideWindow'))) {
        await act(kind, action, name, true)
        return
      }
      setMsg(errText(ex))
    }
  }
  const logs = async (kind: 'docker' | 'systemd', name: string) => {
    setLogText('')
    try {
      const res = await api<{ output: string }>(`/api/vps/${id}/logs`, {
        method: 'POST',
        body: JSON.stringify({ kind, name, lines: 200 }),
      })
      setLogText(res.output || '')
    } catch (ex) { setMsg(errText(ex)) }
  }
  const field = (k: string) => {
    const v = payload?.[k]
    return v == null ? '' : String(v)
  }
  const containers = field('containers').split(';').filter(Boolean)
  const units = field('systemd_running').split(';').filter(Boolean)
  const failed = field('systemd_failed').split(';').filter(Boolean)
  const updates = Number(field('security_updates') || 0)
  const certAt = Number(field('cert_not_after') || 0)
  const certDays = certAt > 0 ? Math.floor((certAt * 1000 - now) / 86400000) : null
  const needReboot = field('need_reboot') === 'true' || payload?.need_reboot === true
  const bad = (line: string) => /exited|unhealthy|restarting/i.test(line)
  const run = async (action: string, name: string, extra: Record<string, unknown> = {}, outside = false) => {
    if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
    if (!outside) {
      if (action === 'restart' || action === 'stop') {
        if (!(await confirmImpact('docker', action, name))) return
      } else if (!extra.confirm_danger && !confirm(`${action} ${name}?`)) {
        return
      }
    }
    try {
      const t = await api<{ id: string }>(`/api/vps/${id}/docker`, {
        method: 'POST',
        body: JSON.stringify({ action, name, confirm: true, confirm_outside_window: outside, ...extra }),
      })
      setMsg(`task ${t.id}`)
    } catch (ex) {
      const e = ex as Error & { status?: number }
      if (e.status === 409 && !outside && confirm(t('outsideWindow'))) {
        await run(action, name, extra, true)
        return
      }
      setMsg(errText(ex))
    }
  }
  const danger = async (action: string, name: string) => {
    if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
    if (!(await confirmImpact('docker', action, name))) return
    if (!confirm(`${action} ${name}?`)) return
    if (!confirm('This removes data or stops a project. Continue?')) return
    await run(action, name, { confirm_danger: true }, false)
  }
  const backupCfg = async (outside = false) => {
    if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
    const preview = backupPaths.length
      ? `Paths (${backupPaths.length}): ${backupPaths.slice(0, 8).join(', ')}${backupPaths.length > 8 ? '…' : ''}`
      : 'Archive whitelist config paths'
    if (!outside && !confirm(`${preview}\n\nArchive into /var/backups/vpshub/? This waits for a second approval.`)) return
    try {
      const t = await api<{ id: string }>(`/api/vps/${id}/config-backup`, {
        method: 'POST',
        body: JSON.stringify({ confirm: true, confirm_outside_window: outside }),
      })
      setMsg(`task ${t.id}`)
    } catch (ex) {
      const e = ex as Error & { status?: number }
      if (e.status === 409 && !outside && confirm(t('outsideWindow'))) {
        await backupCfg(true)
        return
      }
      setMsg(errText(ex))
    }
  }
  const restoreCfg = async (outside = false) => {
    if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
    const stamp = restoreStamp.trim()
    if (!/^\d{14}$/.test(stamp)) {
      setMsg('stamp must be 14 digits')
      return
    }
    const dry = restoreDry
    if (!outside && !dry && !confirm(`Restore config archives from /var/backups/vpshub/${stamp}/? This waits for a second approval.`)) return
    try {
      const task = await api<{ id: string }>(`/api/vps/${id}/config-restore`, {
        method: 'POST',
        body: JSON.stringify({ stamp, confirm: true, dry_run: dry, confirm_outside_window: outside }),
      })
      setMsg(`task ${task.id}`)
      setRestoreOpen(false)
    } catch (ex) {
      const e = ex as Error & { status?: number }
      if (e.status === 409 && !outside && confirm(t('outsideWindow'))) {
        await restoreCfg(true)
        return
      }
      setMsg(errText(ex))
    }
  }
  const hasSummary = needReboot || updates >= 1 || (certDays != null && certDays <= 14) || !!field('kernel') || !!field('loadavg')
  return (
    <div className="card mt-4">
      <div className="page-toolbar !mb-3">
        <h3 className="form-section-title !mb-0">{t('hostOps')}</h3>
        {readOnly ? <span className="badge warn">{t('readOnlyMode')}</span> : null}
        {needReboot ? <span className="badge warn">{t('rebootRequired')}</span> : null}
        {updates >= 1 ? <span className="badge err">{t('securityUpdatesN').replace('{n}', String(updates))}</span> : null}
        {certDays != null && certDays <= 14 ? <span className="badge err">{t('certExpiresIn').replace('{n}', String(certDays))}</span> : null}
      </div>
      {hasSummary && (
        <div className="ops-soft mb-3">
          <p className="stat-section-label !mb-1">{t('scanSummary')}</p>
          <p className="text-sm muted mb-2">
            {[
              field('kernel') && `kernel ${field('kernel')}`,
              field('loadavg') && `load ${field('loadavg')}`,
              field('os_id') && `${field('os_id')} ${field('os_version')}`,
              Number(field('cpu_cores')) > 0 && `${t('cpuCores')} ${field('cpu_cores')}`,
              field('virt') && field('virt') !== 'unknown' && `${t('virtualization')} ${field('virt')}`,
              field('firewall') && `${t('firewall')} ${field('firewall')}`,
              field('timezone') && `${t('timezone')} ${field('timezone')}`,
              Number(field('swap_total_kb')) > 0 && `${t('swap')} ${Math.round(Number(field('swap_total_kb')) / 1024)} MiB`,
            ].filter(Boolean).join(' · ')}
          </p>
          {(needReboot || updates >= 1) && (
            <div className="settings-actions !mt-0">
              <button className="btn secondary" disabled={readOnly} onClick={async () => {
                try {
                  const r = await api<{ id: string }>('/api/tasks', {
                    method: 'POST',
                    body: JSON.stringify({
                      type: 'sysupgrade', vps_ids: [Number(id)], dry_run: true, risk_level: 'low', confirm: false,
                      payload: { package_manager: 'apt', scope: 'security', reboot: false },
                    }),
                  })
                  setMsg(`task ${r.id}`)
                } catch (ex) { setMsg(errText(ex)) }
              }}>{t('sysupgradeSecurity')}</button>
              <button className="btn secondary" disabled={readOnly} onClick={async () => {
                if (!confirm('Live security sysupgrade on this host? Prefer dry-run first.')) return
                try {
                  const r = await api<{ id: string }>('/api/tasks', {
                    method: 'POST',
                    body: JSON.stringify({
                      type: 'sysupgrade', vps_ids: [Number(id)], dry_run: false, risk_level: 'high', confirm: true,
                      payload: { package_manager: 'apt', scope: 'security', reboot: false },
                    }),
                  })
                  setMsg(`task ${r.id}`)
                } catch (ex) { setMsg(errText(ex)) }
              }}>{t('sysupgradeLive')}</button>
            </div>
          )}
          <p className="muted text-xs mt-2">{t('configBackupHint')}</p>
          {!!tplPaths.length && <p className="muted text-xs">{t('fromTemplates')}: {tplPaths.join(', ')}</p>}
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <p className="stat-section-label">{t('containers')}</p>
          <div className="settings-actions !mt-0 mb-2">
            <button className="btn secondary" disabled={readOnly} onClick={() => backupCfg(false)} title={backupPaths.slice(0, 12).join('\n')}>
              {t('backupConfigs')}{backupPaths.length ? ` (${backupPaths.length})` : ''}
            </button>
            <button className="btn secondary" disabled={readOnly} onClick={() => setRestoreOpen((v) => !v)}>{t('restoreConfigs')}</button>
            <button className="btn secondary" onClick={async () => {
              try {
                const res = await api<{ output: string }>(`/api/vps/${id}/docker/query`, { method: 'POST', body: JSON.stringify({ action: 'stats' }) })
                setLogText(res.output)
              } catch (ex) { setMsg(errText(ex)) }
            }}>{t('dockerStats')}</button>
            <button className="btn secondary" onClick={async () => {
              try {
                const res = await api<{ output: string }>(`/api/vps/${id}/docker/query`, { method: 'POST', body: JSON.stringify({ action: 'images' }) })
                setLogText(res.output)
              } catch (ex) { setMsg(errText(ex)) }
            }}>{t('dockerImages')}</button>
            <button className="btn secondary" disabled={readOnly} onClick={() => danger('image_prune', '')}>{t('pruneDangling')}</button>
          </div>
          {restoreOpen && (
            <div className="ops-soft mb-3 text-sm space-y-2">
              <div className="field !mb-0">
                <label>{t('restoreStamp')}</label>
                {!!stamps.length && (
                  <select className="mb-1" value={stamps.includes(restoreStamp) ? restoreStamp : ''} onChange={(e) => setRestoreStamp(e.target.value)} disabled={readOnly}>
                    <option value="">— {t('selectStamp')} —</option>
                    {stamps.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                )}
                <input value={restoreStamp} onChange={(e) => setRestoreStamp(e.target.value)} placeholder="20240101120000" disabled={readOnly} />
              </div>
              <label className="check-row !mb-0">
                <input type="checkbox" checked={restoreDry} onChange={(e) => setRestoreDry(e.target.checked)} disabled={readOnly} />
                {t('dryRun')}
              </label>
              <div className="settings-actions !mt-0">
                <button className="btn" disabled={readOnly} onClick={() => restoreCfg(false)}>{t('restore')}</button>
                <button className="btn secondary" onClick={() => setRestoreOpen(false)}>{t('cancel')}</button>
              </div>
            </div>
          )}
          {containers.map((line) => {
            const name = line.split('|')[0]
            return (
              <div key={line} className="ops-service-row">
                <span className="flex-1 truncate min-w-0">{line}</span>
                {bad(line) ? <span className="badge err">bad</span> : <span className="badge ok">ok</span>}
                <button className="btn secondary" onClick={() => logs('docker', name)}>{t('logs')}</button>
                <button className="btn secondary" disabled={readOnly} onClick={() => act('docker', 'restart', name)}>{t('restart')}</button>
                <button className="btn secondary" disabled={readOnly} onClick={() => danger('rm', name)}>{t('delete')}</button>
              </div>
            )
          })}
          {!containers.length && <p className="muted text-sm">{t('noContainers')}</p>}
          <div className="mt-3 flex flex-wrap gap-2 items-end">
            <div className="field !mb-0"><label>{t('composeDir')}</label><input value={dir} onChange={(e) => setDir(e.target.value)} disabled={readOnly} /></div>
            <button className="btn secondary" disabled={readOnly} onClick={() => run('compose_pull_up', dir, { dry_run: true })}>{t('composeConfig')}</button>
            <button className="btn secondary" disabled={readOnly} onClick={() => run('compose_pull_up', dir)}>{t('composePullUp')}</button>
            <button className="btn secondary" disabled={readOnly} onClick={() => danger('compose_down', dir)}>{t('composeDown')}</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 items-end">
            <div className="field !mb-0"><label>{t('volume')}</label><input value={volume} onChange={(e) => setVolume(e.target.value)} disabled={readOnly} /></div>
            <button className="btn secondary" onClick={() => danger('volume_rm', volume)} disabled={readOnly || !volume}>{t('deleteVolume')}</button>
          </div>
        </div>
        <div>
          <p className="stat-section-label">{t('systemd')}</p>
          {!!failed.length && (
            <div className="mb-3">
              <p className="text-sm mb-1"><span className="badge err">{t('failedUnits')}</span></p>
              {failed.map((u) => (
                <div key={u} className="ops-service-row">
                  <span className="flex-1 min-w-0">{u}</span>
                  <span className="muted text-xs">{field('systemd_fail_reason').split(';').find((r) => r.startsWith(u + '='))?.split('=')[1]}</span>
                  <button className="btn secondary" disabled={readOnly} onClick={() => act('systemd', 'restart', u.endsWith('.service') ? u : u + '.service')}>{t('restart')}</button>
                </div>
              ))}
            </div>
          )}
          {units.slice(0, 30).map((u) => (
            <div key={u} className="ops-service-row">
              <span className="flex-1 min-w-0">{u}</span>
              <span className="badge ok">ok</span>
              <button className="btn secondary" onClick={() => logs('systemd', u.endsWith('.service') ? u : u + '.service')}>{t('logs')}</button>
              <button className="btn secondary" disabled={readOnly} onClick={() => act('systemd', 'restart', u.endsWith('.service') ? u : u + '.service')}>{t('restart')}</button>
            </div>
          ))}
          {!units.length && <p className="muted text-sm">{t('noUnits')}</p>}
        </div>
      </div>
      {msg.startsWith('task ') && <p className="muted mt-3"><Link to={`/tasks/${msg.replace('task ', '')}`}>{msg}</Link></p>}
      {msg && !msg.startsWith('task ') && <p className="error text-sm mt-3">{msg}</p>}
      {logText && <pre className="ops-soft mt-3 text-xs whitespace-pre-wrap max-h-64 overflow-auto">{logText}</pre>}
    </div>
  )
}
