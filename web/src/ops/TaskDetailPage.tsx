import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, apiUrl } from '../api'
import type { VPS } from '../api'
import { t } from '../i18n'
import { decideTask } from '../lib/opsActions'

export function TaskDetailPage({ shell }: { shell: (n: ReactNode) => ReactNode }) {
  const { id } = useParams()
  const [data, setData] = useState<{
    task: {
      id: string; status: string; type: string; risk_level: string
      concurrency?: number; timeout_sec?: number; retry_max?: number
      roll_batch?: number; fail_threshold?: number; dry_run?: boolean
      payload?: string; created_by?: string; created_at?: string
    }
    items: { id: number; vps_id: number; status: string; attempt?: number; log_text: string; error?: string; result?: string }[]
  } | null>(null)
  const [vpsNames, setVpsNames] = useState<Record<number, string>>({})
  const [err, setErr] = useState('')
  useEffect(() => {
    api<{ task: typeof data extends null ? never : NonNullable<typeof data>['task']; items: NonNullable<typeof data>['items'] }>(`/api/tasks/${id}`)
      .then((res) => setData(res as NonNullable<typeof data>))
      .catch((ex) => setErr((ex as Error).message))
    api<VPS[]>('/api/vps').then((list) => {
      const m: Record<number, string> = {}
      for (const v of list ?? []) m[v.id] = v.name
      setVpsNames(m)
    }).catch(() => {})
    const es = new EventSource(apiUrl(`/api/tasks/${id}/stream`), { withCredentials: true })
    es.onmessage = (ev) => {
      try { setData(JSON.parse(ev.data)) } catch { /* ignore */ }
    }
    es.addEventListener('error', () => setErr((cur) => cur || 'stream closed'))
    es.addEventListener('done', () => es.close())
    return () => es.close()
  }, [id])
  const task = data?.task
  let onFail = 'pause'
  let payloadSummary = ''
  try {
    const p = JSON.parse(task?.payload || '{}') as {
      on_fail?: string; command?: string; script_id?: number; module?: string; package_manager?: string
    }
    if (p.on_fail === 'continue') onFail = 'continue'
    if (p.command) payloadSummary = `cmd: ${p.command}`
    else if (p.script_id) payloadSummary = `script #${p.script_id}`
    else if (p.module) payloadSummary = `module: ${p.module}`
    else if (p.package_manager) payloadSummary = `sysupgrade ${p.package_manager}`
  } catch { /* ignore */ }
  const act = async (fn: () => Promise<unknown>, label: string) => {
    setErr('')
    try { await fn() } catch (ex) { setErr(`${label}: ${(ex as Error).message}`) }
  }
  return shell(
    <div>
      <h2 className="text-xl mb-3">{t('task')} {id?.slice(0, 8)}</h2>
      <p className="mb-1">{t('status')}: {task?.status ?? '…'} · {task?.type} · {task?.risk_level}{task?.dry_run ? ` · ${t('dryRun')}` : ''}</p>
      {task && (
        <p className="muted text-sm mb-2">
          concurrency={task.concurrency ?? '—'} · timeout={task.timeout_sec ?? '—'}s · retry_max={task.retry_max ?? 0}
          {' · '}roll_batch={task.roll_batch ?? 0} · fail_threshold={task.fail_threshold ?? '—'}
          {' · '}on_fail={onFail}
          {task.created_by ? ` · by ${task.created_by}` : ''}
          {task.created_at ? ` · ${new Date(task.created_at).toLocaleString()}` : ''}
        </p>
      )}
      {payloadSummary && <p className="muted text-sm mb-2">{payloadSummary}</p>}
      <div className="flex flex-wrap gap-2 mb-3">
        {data?.task.status === 'waiting_approval' && (
          <>
            <button className="btn" onClick={() => { if (!id) return; act(() => decideTask(id, 'approve'), 'approve') }}>{t('approve')}</button>
            <button className="btn secondary" onClick={() => { if (!id || !confirm(t('confirmRejectTask'))) return; act(() => decideTask(id, 'reject'), 'reject') }}>{t('reject')}</button>
          </>
        )}
        <button className="btn secondary" onClick={() => act(() => api(`/api/tasks/${id}/cancel`, { method: 'POST' }), 'cancel')}>{t('cancel')}</button>
        <button className="btn secondary" onClick={() => act(() => api(`/api/tasks/${id}/retry-failed`, { method: 'POST' }), 'retry')}>{t('retryFailed')}</button>
        <Link className="btn secondary" to={`/audit?q=${encodeURIComponent(id || '')}`}>{t('audit')}</Link>
        <button className="btn secondary" onClick={async () => {
          try {
            const res = await fetch(apiUrl(`/api/tasks/${id}/export`), { credentials: 'include' })
            if (!res.ok) { setErr(t('exportFailed')); return }
            const blob = await res.blob()
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `task-${id}.json`
            a.click()
            URL.revokeObjectURL(url)
          } catch (ex) { setErr((ex as Error).message) }
        }}>{t('export')}</button>
      </div>
      {err && <p className="error text-sm mb-2">{err}</p>}
      {(data?.items ?? []).map((it) => (
        <div className="card mb-3" key={it.id}>
          <p>
            <Link to={`/vps/${it.vps_id}`}>{vpsNames[it.vps_id] || `VPS ${it.vps_id}`}</Link>
            {' · '}{it.status} · {t('attempt')} {it.attempt ?? 0}
          </p>
          {it.error && <p className="error text-sm">{it.error}</p>}
          {it.result && !it.error && <p className="muted text-sm">{it.result}</p>}
          <pre className="text-xs whitespace-pre-wrap mt-2 max-h-64 overflow-auto">{it.log_text || '…'}</pre>
        </div>
      ))}
    </div>,
  )
}
export default TaskDetailPage
