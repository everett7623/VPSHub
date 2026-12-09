import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiUrl, formatApiError, parseParamsSchema } from '../api'
import type { VPS } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'
import { decideTask } from '../lib/opsActions'

export function TasksPage() {
  const sp0 = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
  const initialStatus = sp0.get('status') || ''
  const [statusFilter, setStatusFilter] = useState(initialStatus)
  const pageSize = 50
  const [taskRows, setTaskRows] = useState<{ id: string; type: string; status: string; risk_level: string; created_at: string; dry_run?: boolean }[]>([])
  const [taskOffset, setTaskOffset] = useState(0)
  const [taskHasMore, setTaskHasMore] = useState(true)
  const [loadingMoreTasks, setLoadingMoreTasks] = useState(false)
  const list = useQuery({
    queryKey: ['tasks', statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams()
      if (statusFilter) qs.set('status', statusFilter)
      qs.set('limit', String(pageSize))
      qs.set('offset', '0')
      return api<{ id: string; type: string; status: string; risk_level: string; created_at: string; dry_run?: boolean }[]>(
        `/api/tasks?${qs.toString()}`,
      )
    },
    refetchInterval: (q) => {
      if (typeof document !== 'undefined' && document.hidden) return false
      const rows = q.state.data ?? []
      const active = rows.some((t) => t.status === 'pending' || t.status === 'running' || t.status === 'waiting_approval')
      return active ? 3000 : false
    },
  })
  useEffect(() => {
    const data = list.data ?? []
    setTaskRows(data)
    setTaskOffset(data.length)
    setTaskHasMore(data.length >= pageSize)
  }, [list.data])
  const loadMoreTasks = async () => {
    setLoadingMoreTasks(true)
    try {
      const qs = new URLSearchParams()
      if (statusFilter) qs.set('status', statusFilter)
      qs.set('limit', String(pageSize))
      qs.set('offset', String(taskOffset))
      const more = await api<{ id: string; type: string; status: string; risk_level: string; created_at: string; dry_run?: boolean }[]>(
        `/api/tasks?${qs.toString()}`,
      )
      setTaskRows((cur) => [...cur, ...more])
      setTaskOffset((n) => n + more.length)
      setTaskHasMore(more.length >= pageSize)
    } finally { setLoadingMoreTasks(false) }
  }
  const vps = useQuery({ queryKey: ['vps'], queryFn: () => api<VPS[]>('/api/vps') })
  const [type, setType] = useState(sp0.get('type') || 'shell')
  const [cmd, setCmd] = useState('uname -a')
  const [scriptId, setScriptId] = useState('')
  const scripts = useQuery({
    queryKey: ['scripts', 'runnable'],
    queryFn: () => api<{ id: number; name: string; status: string; params_schema?: string; allow_batch?: boolean; allow_production?: boolean }[]>('/api/scripts'),
    enabled: type === 'script',
  })
  const runnableScripts = (scripts.data ?? []).filter((s) => s.status === 'approved' || s.status === 'published')
  const selectedScript = runnableScripts.find((s) => String(s.id) === scriptId)
  const scriptDetail = useQuery({
    queryKey: ['script', scriptId],
    queryFn: () => api<{ id: number; params_schema?: string; allow_batch?: boolean; allow_production?: boolean }>(`/api/scripts/${scriptId}`),
    enabled: type === 'script' && !!scriptId,
  })
  const paramDefs = parseParamsSchema(scriptDetail.data?.params_schema ?? selectedScript?.params_schema)
  const [paramValues, setParamValues] = useState<Record<string, string>>({})
  const [advancedJSON, setAdvancedJSON] = useState(false)
  const [moduleName, setModuleName] = useState(sp0.get('module') || 'xray')
  const [version, setVersion] = useState('')
  const [sha, setSha] = useState('')
  const [url, setUrl] = useState('')
  const [pm, setPm] = useState('apt')
  const [scope, setScope] = useState('all')
  const [planPreview, setPlanPreview] = useState('')
  const modules = useQuery({
    queryKey: ['modules'],
    queryFn: () => api<{ name: string; dependencies?: string[]; config_paths?: string[]; install_bin?: string; risk_level?: string }[]>('/api/modules'),
    enabled: type === 'upgrade',
  })
  const impact = useQuery({
    queryKey: ['impact', moduleName],
    queryFn: () => api<{ depends_on: string[]; depended_on_by: string[] }>(`/api/services/impact?name=${encodeURIComponent(moduleName)}`),
    enabled: type === 'upgrade' && !!moduleName,
  })
  const matrix = useQuery({
    queryKey: ['matrix', 'upgrade-hint'],
    queryFn: () => api<{ vps_id: number; service_type: string; version?: string }[]>('/api/matrix'),
    enabled: type === 'upgrade',
  })
  const initialVps = sp0.get('vps') ? Number(sp0.get('vps')) : NaN
  const [ids, setIds] = useState<number[]>(Number.isFinite(initialVps) && initialVps > 0 ? [initialVps] : [])
  const [canary, setCanary] = useState<number[]>([])
  const [rollBatch, setRollBatch] = useState('0')
  const [concurrency, setConcurrency] = useState('2')
  const [failThreshold, setFailThreshold] = useState('0.5')
  const [retryMax, setRetryMax] = useState('0')
  const [timeoutSec, setTimeoutSec] = useState('120')
  const [dry, setDry] = useState(true)
  const [onFail, setOnFail] = useState<'pause' | 'continue'>('pause')
  const [scriptParams, setScriptParams] = useState('{}')
  const [reboot, setReboot] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!scriptId) { setParamValues({}); return }
    const next: Record<string, string> = {}
    for (const d of paramDefs) next[d.name] = paramValues[d.name] ?? ''
    setParamValues(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when script/schema changes
  }, [scriptId, scriptDetail.data?.params_schema])
  const exportTask = async (id: string) => {
    try {
      const res = await fetch(apiUrl(`/api/tasks/${id}/export`), { credentials: 'include' })
      if (!res.ok) { setMsg('export failed'); return }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `task-${id}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (ex) { setMsg((ex as Error).message) }
  }

  const scriptFlags = {
    allow_batch: scriptDetail.data?.allow_batch ?? selectedScript?.allow_batch,
    allow_production: scriptDetail.data?.allow_production ?? selectedScript?.allow_production,
  }
  const selectedModule = (modules.data ?? []).find((m) => m.name === moduleName)
  const matrixVersion = ids.length === 1
    ? (matrix.data ?? []).find((r) => r.vps_id === ids[0] && r.service_type === moduleName)?.version
    : undefined

  const create = async (outside = false) => {
    setMsg('')
    let payload: Record<string, unknown> = { command: cmd }
    if (type === 'script') {
      if (ids.length > 1 && scriptFlags.allow_batch === false) {
        setMsg(t('scriptNoBatch')); return
      }
      const prodBlocked = (vps.data ?? []).filter((v) => ids.includes(v.id) && v.environment === 'production' && scriptFlags.allow_production === false)
      if (prodBlocked.length) {
        setMsg(t('scriptNoProd').replace('{names}', prodBlocked.map((v) => v.name).join(', '))); return
      }
      let params: Record<string, string> = {}
      if (advancedJSON || !paramDefs.length) {
        try { params = JSON.parse(scriptParams || '{}') } catch { setMsg('script params must be JSON'); return }
      } else {
        for (const d of paramDefs) {
          if (d.required && !(paramValues[d.name] || '').trim()) {
            setMsg(`Missing required param: ${d.name}`)
            return
          }
          if ((paramValues[d.name] || '').trim()) params[d.name] = paramValues[d.name]
        }
      }
      payload = { script_id: Number(scriptId), params }
    }
    if (type === 'sysupgrade') payload = { package_manager: pm, scope, reboot }
    if (type === 'upgrade') payload = { module: moduleName, version, sha256: sha, download_url: url }
    try {
      const t = await api<{ id: string }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          type, vps_ids: ids, dry_run: dry, risk_level: dry ? 'low' : 'high', confirm: !dry,
          confirm_outside_window: outside, payload,
          concurrency: Math.max(1, parseInt(concurrency, 10) || 2),
          roll_batch: Math.max(0, parseInt(rollBatch, 10) || 0),
          canary_vps_ids: canary,
          fail_threshold: Math.min(1, Math.max(0.01, parseFloat(failThreshold) || 0.5)),
          retry_max: Math.min(9, Math.max(0, parseInt(retryMax, 10) || 0)),
          timeout_sec: Math.max(10, parseInt(timeoutSec, 10) || 120),
          on_fail: onFail,
        }),
      })
      setMsg(`Task ${t.id} created`)
      list.refetch()
    } catch (ex) {
      const e = ex as Error & { status?: number; data?: { error?: string; vps?: string } }
      if (e.status === 409 && !outside && confirm('Outside maintenance window. Run anyway?')) {
        await create(true)
        return
      }
      if (e.status === 403 && (e.data?.error === 'op_mode_blocks' || e.message.includes('op_mode'))) {
        setMsg(e.data?.vps
          ? `Blocked: VPS "${e.data.vps}" op_mode rejects this change (readonly / risk too high)`
          : e.message)
        return
      }
      const msg = formatApiError(e)
      setMsg(msg === 'vault_locked' ? t('vaultLockedHint') : msg)
    }
  }

  const blockedTargets = (vps.data ?? []).filter((v) => {
    if (!ids.includes(v.id)) return false
    if (v.op_mode === 'readonly_monitor' || v.op_mode === 'no_changes') return true
    if (!dry && v.op_mode !== 'high_risk_allowed') return true
    return false
  })

  const taskStatusBadge = (st: string) => {
    if (st === 'success') return 'ok'
    if (st === 'failed' || st === 'timeout' || st === 'cancelled') return 'err'
    if (st === 'waiting_approval' || st === 'partial' || st === 'running' || st === 'pending') return 'warn'
    return ''
  }
  const riskBadge = (r: string) => (r === 'high' || r === 'critical' ? 'err' : r === 'medium' ? 'warn' : '')

  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('tasks')}</h2>
        <select className="field" style={{ width: 180 }} value={statusFilter} onChange={(e) => {
          const v = e.target.value
          setStatusFilter(v)
          const url = v ? `/tasks?status=${encodeURIComponent(v)}` : '/tasks'
          window.history.replaceState(null, '', url)
        }}>
          <option value="">{t('allStatus')}</option>
          <option value="waiting_approval">waiting_approval</option>
          <option value="pending">pending</option>
          <option value="running">running</option>
          <option value="success">success</option>
          <option value="failed">failed</option>
          <option value="partial">partial</option>
          <option value="skipped">skipped</option>
          <option value="timeout">timeout</option>
          <option value="cancelled">cancelled</option>
        </select>
      </div>
      <div className="card mb-4">
        <h3 className="form-section-title">{t('newTask')}</h3>
        <div className="field"><label>{t('type')}</label>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="shell">shell</option>
            <option value="script">script</option>
            <option value="sysupgrade">sysupgrade</option>
            <option value="upgrade">upgrade</option>
          </select>
        </div>
        {type === 'shell' && <div className="field"><label>{t('command')}</label><textarea value={cmd} onChange={(e) => setCmd(e.target.value)} rows={3} /></div>}
        {type === 'script' && (
          <>
            <div className="field"><label>{t('selectScript')}</label>
              <select value={scriptId} onChange={(e) => setScriptId(e.target.value)}>
                <option value="">—</option>
                {runnableScripts.map((s) => <option key={s.id} value={s.id}>{s.name} (#{s.id})</option>)}
              </select>
            </div>
            {!!paramDefs.length && !advancedJSON && (
              <div className="grid md:grid-cols-2 gap-2 mb-2">
                {paramDefs.map((d) => (
                  <div className="field !mb-0" key={d.name}>
                    <label>{d.name}{d.required ? ' *' : ''}</label>
                    <input value={paramValues[d.name] ?? ''} onChange={(e) => setParamValues((cur) => ({ ...cur, [d.name]: e.target.value }))} />
                  </div>
                ))}
              </div>
            )}
            {(advancedJSON || !paramDefs.length) && (
              <div className="field"><label>{t('paramsJSON')}</label><input value={scriptParams} onChange={(e) => setScriptParams(e.target.value)} placeholder='{"MSG":"hello"}' /></div>
            )}
            {!!paramDefs.length && (
              <label className="flex items-center gap-2 mb-2 text-sm muted">
                <input type="checkbox" checked={advancedJSON} onChange={(e) => setAdvancedJSON(e.target.checked)} /> {t('advancedJSON')}
              </label>
            )}
            {scriptId && (
              <p className="muted text-xs mb-2">
                allow_batch={String(scriptFlags.allow_batch ?? '—')} · allow_production={String(scriptFlags.allow_production ?? '—')}
                {ids.length > 1 && scriptFlags.allow_batch === false ? <> · <span className="warn">{t('scriptNoBatch')}</span></> : null}
              </p>
            )}
          </>
        )}
        {type === 'sysupgrade' && (
          <>
            <div className="grid md:grid-cols-2 gap-3">
              <div className="field"><label>{t('packageManager')}</label>
                <select value={pm} onChange={(e) => setPm(e.target.value)}>
                  <option value="apt">apt</option><option value="dnf">dnf</option><option value="yum">yum</option><option value="apk">apk</option><option value="pacman">pacman</option>
                </select>
              </div>
              <div className="field"><label>{t('scope')}</label>
                <select value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="all">all</option>
                  <option value="security">security</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 mb-2 text-sm">
              <input type="checkbox" checked={reboot} onChange={(e) => setReboot(e.target.checked)} />
              Reboot if required (ignored for production)
            </label>
            <p className="warn text-sm mb-2">
              System upgrades can restart services, break reverse proxies, and require reboot.
              Prefer dry-run first; production never auto-reboots. Check maintenance windows before running.
            </p>
          </>
        )}
        {type === 'upgrade' && (
          <div className="grid md:grid-cols-2 gap-3">
            <div className="field"><label>{t('module')}</label>
              <select value={moduleName} onChange={(e) => setModuleName(e.target.value)}>
                {(modules.data ?? []).map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
                {!(modules.data ?? []).some((m) => m.name === moduleName) && moduleName && (
                  <option value={moduleName}>{moduleName}</option>
                )}
              </select>
            </div>
            <div className="field"><label>{t('version')}</label><input value={version} onChange={(e) => setVersion(e.target.value)} /></div>
            <div className="field"><label>SHA256</label><input value={sha} onChange={(e) => setSha(e.target.value)} /></div>
            <div className="field"><label>{t('downloadUrl')}</label><input value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          </div>
        )}
        {type === 'upgrade' && (
          <div className="muted text-sm mb-3 space-y-1">
            {matrixVersion && <p>{t('currentModuleVersion')}: <code>{matrixVersion}</code></p>}
            {selectedModule && (
              <p>
                risk={selectedModule.risk_level || '—'}
                {selectedModule.install_bin ? ` · bin ${selectedModule.install_bin}` : ''}
                {selectedModule.config_paths?.length ? ` · configs ${selectedModule.config_paths.join(', ')}` : ''}
              </p>
            )}
            <p>Depends on: {(impact.data?.depends_on?.length ? impact.data.depends_on : selectedModule?.dependencies)?.join(', ') || 'none'}</p>
            <p>May affect: {impact.data?.depended_on_by?.join(', ') || 'none listed'}</p>
            <button className="btn secondary" type="button" onClick={async () => {
              setPlanPreview('')
              try {
                const r = await api<{ plan: string }>('/api/modules/upgrade-plan', {
                  method: 'POST',
                  body: JSON.stringify({ module: moduleName, version, sha256: sha, download_url: url }),
                })
                setPlanPreview(r.plan || '(empty plan)')
              } catch (ex) { setPlanPreview((ex as Error).message) }
            }}>{t('previewPlan')}</button>
            {planPreview && <pre className="text-xs whitespace-pre-wrap mt-2 max-h-48 overflow-auto border border-[var(--border)] rounded-[var(--radius)] p-3 bg-[var(--panel-soft)]">{planPreview}</pre>}
          </div>
        )}
        <div className="field"><label>{t('targets')}</label>
          <select multiple className="min-h-24" value={ids.map(String)} onChange={(e) => setIds([...e.target.selectedOptions].map((o) => Number(o.value)))}>
            {(vps.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('canary')}</label>
          <select multiple className="min-h-20" value={canary.map(String)} onChange={(e) => setCanary([...e.target.selectedOptions].map((o) => Number(o.value)))}>
            {ids.map((id) => {
              const v = (vps.data ?? []).find((x) => x.id === id)
              return <option key={id} value={id}>{v?.name ?? id}</option>
            })}
          </select>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          <div className="field"><label>{t('concurrency')}</label><input value={concurrency} onChange={(e) => setConcurrency(e.target.value)} /></div>
          <div className="field"><label>{t('rollBatch')}</label><input value={rollBatch} onChange={(e) => setRollBatch(e.target.value)} /></div>
          <div className="field"><label>{t('failThreshold')}</label><input value={failThreshold} onChange={(e) => setFailThreshold(e.target.value)} /></div>
          <div className="field"><label>{t('retryMax')}</label><input value={retryMax} onChange={(e) => setRetryMax(e.target.value)} /></div>
          <div className="field"><label>{t('timeoutSec')}</label><input value={timeoutSec} onChange={(e) => setTimeoutSec(e.target.value)} /></div>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={dry} onChange={(e) => setDry(e.target.checked)} /> {t('dryRun')}
        </label>
        <div className="field"><label>{t('onFail')}</label>
          <select value={onFail} onChange={(e) => setOnFail(e.target.value as 'pause' | 'continue')}>
            <option value="pause">pause</option>
            <option value="continue">continue</option>
          </select>
        </div>
        {!!blockedTargets.length && (
          <p className="warn text-sm mb-2">
            May be blocked by op_mode: {blockedTargets.map((v) => `${v.name}(${v.op_mode})`).join(', ')}
            {!dry ? ' — live high-risk needs high_risk_allowed' : ''}
          </p>
        )}
        {type === 'script' && ids.length > 1 && scriptFlags.allow_batch === false && (
          <p className="warn text-sm mb-2">{t('scriptNoBatch')}</p>
        )}
        {type === 'script' && scriptFlags.allow_production === false && (vps.data ?? []).some((v) => ids.includes(v.id) && v.environment === 'production') && (
          <p className="warn text-sm mb-2">{t('scriptNoProd').replace('{names}', (vps.data ?? []).filter((v) => ids.includes(v.id) && v.environment === 'production').map((v) => v.name).join(', '))}</p>
        )}
        <button className="btn" onClick={() => create()} disabled={!ids.length || (type === 'script' && !scriptId)}>{t('createTask')}</button>
        {msg && <p className="muted text-sm mt-2">{msg}</p>}
      </div>
      <p className="stat-section-label">{t('taskList')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>ID</th><th>{t('type')}</th><th>{t('status')}</th><th>{t('mode')}</th><th>{t('risk')}</th><th>{t('when')}</th><th></th></tr></thead>
          <tbody>
            {taskRows.map((task) => (
              <tr key={task.id}>
                <td><Link to={`/tasks/${task.id}`}><code>{task.id.slice(0, 8)}</code></Link></td>
                <td className="text-sm">{task.type}</td>
                <td><span className={`badge ${taskStatusBadge(task.status)}`}>{task.status}</span></td>
                <td className="text-xs muted">{task.dry_run ? t('dryRun') : t('liveRun')}</td>
                <td><span className={`badge ${riskBadge(task.risk_level)}`}>{task.risk_level}</span></td>
                <td className="muted text-xs">{task.created_at ? new Date(task.created_at).toLocaleString() : '—'}</td>
                <td className="flex flex-wrap gap-1">
                  {task.status === 'waiting_approval' && (
                    <>
                      <button className="btn" onClick={() => decideTask(task.id, 'approve').then(() => list.refetch()).catch((ex) => setMsg((ex as Error).message))}>{t('approve')}</button>
                      <button className="btn secondary" onClick={() => { if (!confirm(t('confirmRejectTask'))) return; decideTask(task.id, 'reject').then(() => list.refetch()).catch((ex) => setMsg((ex as Error).message)) }}>{t('reject')}</button>
                    </>
                  )}
                  {(task.status === 'failed' || task.status === 'partial' || task.status === 'timeout') && (
                    <button className="btn secondary" onClick={() => api(`/api/tasks/${task.id}/retry-failed`, { method: 'POST' }).then(() => list.refetch()).catch((ex) => setMsg((ex as Error).message))}>{t('retryFailed')}</button>
                  )}
                  <button className="btn secondary" onClick={() => exportTask(task.id)}>{t('export')}</button>
                  <button className="btn secondary" onClick={() => api(`/api/tasks/${task.id}/cancel`, { method: 'POST' }).then(() => list.refetch())}>{t('cancel')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.isLoading && !taskRows.length && <p className="muted text-sm p-3">{t('emptyTasks')}</p>}
        {taskHasMore && (
          <button className="btn secondary mt-3" disabled={loadingMoreTasks} onClick={loadMoreTasks}>
            {loadingMoreTasks ? t('loading') : t('loadMore')}
          </button>
        )}
      </div>
    </Shell>
  )
}
export default TasksPage
