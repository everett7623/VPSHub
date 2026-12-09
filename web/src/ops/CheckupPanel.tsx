import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import type { CheckupFinding } from '../lib/opsActions'

const AREA_KEYS: Record<string, 'areaMonitor' | 'areaCleanup' | 'areaUpgrade' | 'areaOptimize' | 'areaSecurity'> = {
  monitor: 'areaMonitor',
  cleanup: 'areaCleanup',
  upgrade: 'areaUpgrade',
  optimize: 'areaOptimize',
  security: 'areaSecurity',
}

export function CheckupPanel({ id, refresh = 0, opMode = 'normal_tasks', onScanned }: {
  id: string
  refresh?: number
  opMode?: string
  onScanned?: () => void
}) {
  const [findings, setFindings] = useState<CheckupFinding[]>([])
  const [scannedAt, setScannedAt] = useState('')
  const [aiEnabled, setAiEnabled] = useState(false)
  const [msg, setMsg] = useState('')
  const [advice, setAdvice] = useState('')
  const [asking, setAsking] = useState(false)
  const readOnly = opMode === 'readonly_monitor' || opMode === 'no_changes'

  const load = useCallback(async () => {
    const r = await api<{
      findings: CheckupFinding[]
      scanned_at?: string
      ai_enabled?: boolean
    }>(`/api/vps/${id}/checkup`)
    setFindings(r.findings ?? [])
    setScannedAt(r.scanned_at || '')
    setAiEnabled(!!r.ai_enabled)
  }, [id])

  useEffect(() => {
    let active = true
    api<{
      findings: CheckupFinding[]
      scanned_at?: string
      ai_enabled?: boolean
    }>(`/api/vps/${id}/checkup`).then((r) => {
      if (!active) return
      setFindings(r.findings ?? [])
      setScannedAt(r.scanned_at || '')
      setAiEnabled(!!r.ai_enabled)
    }).catch((ex) => {
      if (active) setMsg((ex as Error).message)
    })
    return () => { active = false }
  }, [id, refresh])

  const findScript = async (name: string) => {
    const list = await api<{ id: number; name: string; status: string }[]>('/api/scripts')
    return (list ?? []).find((s) => s.name === name && (s.status === 'published' || s.status === 'approved'))
  }

  const runAction = async (action?: string) => {
    if (!action) return
    setMsg('')
    try {
      if (action === 'scan') {
        await api(`/api/vps/${id}/scan`, { method: 'POST' })
        setMsg('scan done')
        onScanned?.()
        await load()
        return
      }
      if (action === 'sysupgrade_security') {
        const tsk = await api<{ id: string }>('/api/tasks', {
          method: 'POST',
          body: JSON.stringify({
            type: 'sysupgrade', vps_ids: [Number(id)], dry_run: true, risk_level: 'low', confirm: false,
            payload: { package_manager: 'apt', scope: 'security', reboot: false },
          }),
        })
        setMsg(`task ${tsk.id}`)
        return
      }
      const sc = await findScript(action)
      if (!sc) {
        setMsg(`script "${action}" not published — review in Scripts`)
        return
      }
      if (readOnly) { setMsg(`Blocked by op_mode=${opMode}`); return }
      const tsk = await api<{ id: string }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          type: 'script', vps_ids: [Number(id)], dry_run: true, risk_level: 'low', confirm: false,
          payload: { script_id: sc.id, params: {} },
        }),
      })
      setMsg(`task ${tsk.id}`)
    } catch (ex) { setMsg((ex as Error).message) }
  }

  const askAI = async () => {
    setAdvice('')
    setAsking(true)
    try {
      const r = await api<{ advice: string }>('/api/ai/advise', {
        method: 'POST',
        body: JSON.stringify({ vps_id: Number(id), prompt: '' }),
      })
      setAdvice(r.advice || '')
    } catch (ex) { setMsg((ex as Error).message) }
    finally { setAsking(false) }
  }

  const byArea = (area: string) => findings.filter((f) => f.area === area)
  const areas = ['monitor', 'cleanup', 'upgrade', 'optimize', 'security']

  return (
    <div className="card mt-4" id="checkup">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h3 className="flex-1">{t('checkup')}</h3>
        <button className="btn secondary" onClick={() => runAction('scan')}>{t('runScan')}</button>
        <button className="btn secondary" disabled={!aiEnabled || asking} onClick={askAI}
          title={!aiEnabled ? t('aiDisabled') : undefined}>
          {asking ? t('aiAsking') : t('aiAdvise')}
        </button>
      </div>
      <p className="muted text-sm mb-2">
        {t('checkupHint')}
        {scannedAt ? ` · ${new Date(scannedAt).toLocaleString()}` : ''}
      </p>
      {!aiEnabled && <p className="muted text-xs mb-2">{t('aiDisabled')}</p>}
      <div className="grid md:grid-cols-2 gap-3">
        {areas.map((area) => {
          const rows = byArea(area)
          if (!rows.length) return null
          const key = AREA_KEYS[area]
          return (
            <div key={area} className="border-t border-[var(--border)] pt-2 first:border-t-0 first:pt-0 md:border md:border-[var(--border)] md:rounded md:p-2 md:pt-2">
              <h4 className="text-sm font-medium mb-1 text-[var(--muted)]">{key ? t(key) : area}</h4>
              <ul className="space-y-2 text-sm">
                {rows.map((f) => (
                  <li key={f.id}>
                    <span className={`badge ${f.severity === 'critical' ? 'err' : f.severity === 'warning' ? 'warn' : ''}`}>{f.severity}</span>{' '}
                    <span className="font-medium">{f.title}</span>
                    {f.detail ? <div className="muted text-xs mt-0.5">{f.detail}</div> : null}
                    {f.action && (
                      <button className="btn secondary mt-1" disabled={readOnly && f.action !== 'scan'}
                        onClick={() => runAction(f.action)}>{t('runAction')}: {f.action}</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
      {!findings.length && <p className="muted text-sm">{t('emptyList')}</p>}
      {msg.startsWith('task ') && <p className="muted mt-2"><Link to={`/tasks/${msg.replace('task ', '')}`}>{msg}</Link></p>}
      {msg && !msg.startsWith('task ') && <p className="muted text-sm mt-2">{msg}</p>}
      {advice && (
        <pre className="mt-3 text-sm whitespace-pre-wrap max-h-80 overflow-auto border border-[var(--border)] rounded-[var(--radius)] p-3 bg-[var(--panel-soft)]">{advice}</pre>
      )}
    </div>
  )
}
