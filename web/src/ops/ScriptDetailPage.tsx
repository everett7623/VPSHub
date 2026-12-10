import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import { VPSPicker } from './VpsWidgets'

export function ScriptDetailPage({ shell }: { shell: (n: ReactNode) => ReactNode }) {
  const { id } = useParams()
  type ScriptBody = {
    name: string; status: string; content: string; sha256: string; risk_level: string; version?: string
    params_schema?: string; allow_batch?: boolean; sensitive?: boolean; allow_production?: boolean
    healthcheck_content?: string; rollback_content?: string; category?: string
    source?: string; created_by?: string; reviewed_by?: string
  }
  type ScriptVer = {
    id: number; version: string; sha256: string; status_at_snapshot: string; note?: string
    created_by?: string; created_at: string
  }
  const [data, setData] = useState<{ script: ScriptBody; dangerous: string[] } | null>(null)
  const [versions, setVersions] = useState<ScriptVer[]>([])
  const [content, setContent] = useState('')
  const [healthcheck, setHealthcheck] = useState('')
  const [rollback, setRollback] = useState('')
  const [editMsg, setEditMsg] = useState('')
  const loadVersions = useCallback(
    () => api<ScriptVer[]>(`/api/scripts/${id}/versions`).then(setVersions).catch(() => setVersions([])),
    [id],
  )
  useEffect(() => {
    api<{ script: ScriptBody; dangerous: string[] }>(`/api/scripts/${id}`).then((res) => {
      setData(res)
      setContent(res?.script?.content ?? '')
      setHealthcheck(res?.script?.healthcheck_content ?? '')
      setRollback(res?.script?.rollback_content ?? '')
    }).catch(() => setData(null))
    loadVersions()
  }, [id, loadVersions])
  const reload = async () => {
    const next = await api<{ script: ScriptBody; dangerous: string[] }>(`/api/scripts/${id}`)
    setData(next)
    setContent(next?.script?.content ?? '')
    setHealthcheck(next?.script?.healthcheck_content ?? '')
    setRollback(next?.script?.rollback_content ?? '')
    await loadVersions()
  }
  const setStatus = async (status: string) => {
    setEditMsg('')
    try {
      await api(`/api/scripts/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) })
      await reload()
    } catch (ex) { setEditMsg((ex as Error).message) }
  }
  const setFlags = async (patch: { allow_batch?: boolean; sensitive?: boolean; allow_production?: boolean }) => {
    setEditMsg('')
    try {
      await api(`/api/scripts/${id}/flags`, { method: 'PATCH', body: JSON.stringify(patch) })
      await reload()
    } catch (ex) { setEditMsg((ex as Error).message) }
  }
  const saveBody = async () => {
    setEditMsg('')
    try {
      await api(`/api/scripts/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          content, healthcheck_content: healthcheck, rollback_content: rollback,
        }),
      })
      setEditMsg(t('savedResetDraft'))
      await reload()
    } catch (ex) { setEditMsg((ex as Error).message) }
  }
  const s = data?.script
  const [vpsId, setVpsId] = useState('')
  const [paramsJSON, setParamsJSON] = useState('{}')
  const [runMsg, setRunMsg] = useState('')
  const run = async (outside = false) => {
    setRunMsg('')
    if (!vpsId) { setRunMsg(t('selectAVps')); return }
    let params: Record<string, string> = {}
    try { params = JSON.parse(paramsJSON || '{}') } catch { setRunMsg(t('paramsMustBeJson')); return }
    try {
      const task = await api<{ id: string }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          type: 'script', vps_ids: [Number(vpsId)], risk_level: 'high', confirm: true,
          confirm_outside_window: outside,
          payload: { script_id: Number(id), params },
        }),
      })
      setRunMsg(task.id)
    } catch (ex) {
      const e = ex as Error & { status?: number; data?: { error?: string; vps?: string } }
      if (e.status === 409 && !outside && confirm(t('outsideWindow'))) {
        await run(true)
        return
      }
      if (e.status === 403 && (e.data?.error === 'op_mode_blocks' || e.message.includes('op_mode'))) {
        setRunMsg(e.data?.vps
          ? t('blockedByOpMode').replace('{name}', e.data.vps)
          : e.message)
        return
      }
      setRunMsg(e.message)
    }
  }
  return shell(
    <div>
      <h2 className="text-xl mb-2">{s?.name ?? 'Script'}</h2>
      <p className="muted mb-2">{s?.status} · v{s?.version ?? '—'} · {s?.risk_level} · {s?.sha256}</p>
      <p className="muted text-sm mb-2">
        {s?.category ? `category=${s.category} · ` : ''}
        {s?.source ? `source=${s.source} · ` : ''}
        {s?.created_by ? `by ${s.created_by}` : ''}
        {s?.reviewed_by ? ` · reviewed ${s.reviewed_by}` : ''}
      </p>
      <p className="muted text-sm mb-2">
        batch={s?.allow_batch ? 'yes' : 'no'} · sensitive={s?.sensitive ? 'yes' : 'no'} · production={s?.allow_production ? 'yes' : 'no'}
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <button className="btn secondary" onClick={() => setFlags({ allow_batch: !s?.allow_batch })}>{t('toggleBatch')}</button>
        <button className="btn secondary" onClick={() => setFlags({ sensitive: !s?.sensitive })}>{t('toggleSensitive')}</button>
        <button className="btn secondary" onClick={() => setFlags({ allow_production: !s?.allow_production })}>{t('toggleProduction')}</button>
      </div>
      {s?.params_schema && s.params_schema !== '[]' && (
        <p className="muted text-sm mb-2">{t('paramsSchemaJSON')}: <code>{s.params_schema}</code></p>
      )}
      {(data?.dangerous ?? []).length > 0 && <p className="error mb-2">{t('dangerousPatterns')}: {data?.dangerous.join(', ')}</p>}
      <div className="card mb-3">
        <div className="field"><label>{t('content')}</label><textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} /></div>
        <div className="field"><label>{t('healthcheck')}</label><textarea rows={3} value={healthcheck} onChange={(e) => setHealthcheck(e.target.value)} /></div>
        <div className="field"><label>{t('rollback')}</label><textarea rows={3} value={rollback} onChange={(e) => setRollback(e.target.value)} /></div>
        <button className="btn secondary" onClick={saveBody}>{t('saveBodyDraft')}</button>
        {editMsg && <p className="muted text-sm mt-2">{editMsg}</p>}
      </div>
      <div className="flex gap-2 mb-4">
        {['review', 'approved', 'published', 'disabled', 'archived'].map((st) => (
          <button key={st} className="btn secondary" onClick={() => setStatus(st)}>{st}</button>
        ))}
      </div>
      {(s?.status === 'approved' || s?.status === 'published') && (
        <div className="card flex flex-wrap gap-2 items-end">
          <div className="field !mb-0"><label>{t('runOnVPS')}</label><VPSPicker value={vpsId} onChange={setVpsId} /></div>
          <div className="field !mb-0 flex-1 min-w-48"><label>{t('paramsJSON')}</label><input value={paramsJSON} onChange={(e) => setParamsJSON(e.target.value)} placeholder='{"MSG":"hello"}' /></div>
          <button className="btn" onClick={() => run(false)}>{t('runAction')}</button>
          {runMsg.includes('-') ? <Link to={`/tasks/${runMsg}`}>{runMsg.slice(0, 8)}</Link> : runMsg && <span className="error text-sm">{runMsg}</span>}
        </div>
      )}
      <div className="card mt-4">
        <h3 className="mb-2">{t('versionHistory')}</h3>
        <p className="muted text-sm mb-2">{t('versionHistoryHint')}</p>
        <table className="table">
          <thead><tr><th>{t('verShort')}</th><th>{t('note')}</th><th>SHA</th><th>{t('when')}</th><th></th></tr></thead>
          <tbody>
            {versions.map((v) => (
              <tr key={v.id}>
                <td>{v.version}</td>
                <td className="text-xs">{v.note || v.status_at_snapshot}</td>
                <td className="text-xs muted">{v.sha256.slice(0, 12)}…</td>
                <td className="text-xs muted">{new Date(v.created_at).toLocaleString()}</td>
                <td>
                  <button className="btn secondary" onClick={async () => {
                    if (!confirm(t('confirmRestoreVersion').replace('{ver}', v.version))) return
                    try {
                      await api(`/api/scripts/${id}/versions/${v.id}/restore`, {
                        method: 'POST', body: JSON.stringify({ confirm: true }),
                      })
                      setEditMsg(`Restored ${v.version} → draft`)
                      await reload()
                    } catch (ex) { setEditMsg((ex as Error).message) }
                  }}>{t('restore')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!versions.length && <p className="muted text-sm">{t('noSnapshots')}</p>}
      </div>
    </div>,
  )
}
export default ScriptDetailPage
