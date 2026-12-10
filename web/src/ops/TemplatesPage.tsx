import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import type { Template } from '../lib/opsActions'

export function TemplatesPage({ shell }: { shell: (n: ReactNode) => ReactNode }) {
  type Tpl = Template & { healthcheck?: string; config_paths?: string; usage_count?: number }
  const [rows, setRows] = useState<Tpl[]>([])
  const [editID, setEditID] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [serviceType, setServiceType] = useState('')
  const [deps, setDeps] = useState('')
  const [paths, setPaths] = useState('')
  const [healthcheck, setHealthcheck] = useState('')
  const [risk, setRisk] = useState('medium')
  const [impactState, setImpact] = useState<{ key: string; data: { depends_on: string[]; depended_on_by: string[] } | null }>({
    key: '', data: null,
  })
  const [usageOf, setUsageOf] = useState<{ id: number; name: string; vps: { id: number; name: string }[] } | null>(null)
  const [err, setErr] = useState('')
  const toJSONArray = (raw: string) => JSON.stringify(raw.split(',').map((s) => s.trim()).filter(Boolean))
  const parseList = (_raw: string, fallback: string) => {
    try {
      const arr = JSON.parse(fallback || '[]') as string[]
      if (Array.isArray(arr)) return arr.join(', ')
    } catch { /* ignore */ }
    return ''
  }
  const load = () => api<Tpl[]>('/api/templates').then(setRows).catch((ex) => setErr((ex as Error).message))
  useEffect(() => { load() }, [])
  const impactKey = `${serviceType}|${deps}`
  useEffect(() => {
    if (!serviceType) return
    let active = true
    const q = new URLSearchParams({ name: serviceType, dependencies: toJSONArray(deps) })
    api<{ depends_on: string[]; depended_on_by: string[] }>(`/api/services/impact?${q}`)
      .then((d) => { if (active) setImpact({ key: impactKey, data: d }) })
      .catch(() => { if (active) setImpact({ key: impactKey, data: null }) })
    return () => { active = false }
  }, [serviceType, deps, impactKey])
  const impact = serviceType && impactState.key === impactKey ? impactState.data : null
  const resetForm = () => {
    setEditID(null); setName(''); setServiceType(''); setDeps(''); setPaths(''); setHealthcheck(''); setRisk('medium'); setImpact({ key: '', data: null })
  }
  const save = async () => {
    setErr('')
    const body = {
      name, service_type: serviceType, dependencies: toJSONArray(deps), risk_level: risk || 'medium',
      healthcheck: healthcheck || '', config_paths: toJSONArray(paths),
    }
    try {
      if (editID != null) {
        await api(`/api/templates/${editID}`, { method: 'PUT', body: JSON.stringify(body) })
      } else {
        await api('/api/templates', { method: 'POST', body: JSON.stringify(body) })
      }
      resetForm()
      load()
    } catch (ex) { setErr((ex as Error).message) }
  }
  const startEdit = (t: Tpl) => {
    setEditID(t.id)
    setName(t.name)
    setServiceType(t.service_type)
    try {
      const arr = JSON.parse(t.dependencies || '[]') as string[]
      setDeps(Array.isArray(arr) ? arr.join(', ') : t.dependencies)
    } catch { setDeps(t.dependencies || '') }
    try {
      const arr = JSON.parse(t.config_paths || '[]') as string[]
      setPaths(Array.isArray(arr) ? arr.join(', ') : (t.config_paths || ''))
    } catch { setPaths(t.config_paths || '') }
    setHealthcheck(t.healthcheck || '')
    setRisk(t.risk_level || 'medium')
  }
  const showUsage = async (tpl: Tpl) => {
    try {
      const vps = await api<{ id: number; name: string }[]>(`/api/templates/${tpl.id}/vps`)
      setUsageOf({ id: tpl.id, name: tpl.name, vps: vps ?? [] })
    } catch (ex) { setErr((ex as Error).message) }
  }
  const tplRiskBadge = (r?: string) => (r === 'high' || r === 'critical' ? 'err' : r === 'medium' ? 'warn' : '')
  return shell(
    <div>
      <h2 className="text-xl mb-3">{t('templates')}</h2>
      <div className="card mb-4">
        <h3 className="form-section-title">{editID != null ? t('editTemplate') : t('newTemplate')}</h3>
        <div className="grid md:grid-cols-2 gap-3">
          <div className="field"><label>{t('name')}</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>{t('serviceType')}</label><input value={serviceType} onChange={(e) => setServiceType(e.target.value)} placeholder="nginx" /></div>
          <div className="field"><label>{t('dependencies')}</label><input value={deps} onChange={(e) => setDeps(e.target.value)} placeholder="docker, certificates" /></div>
          <div className="field"><label>{t('configPaths')}</label><input value={paths} onChange={(e) => setPaths(e.target.value)} placeholder="/etc/nginx,/etc/nginx/sites-enabled" /></div>
          <div className="field"><label>{t('healthcheckHint')}</label><input value={healthcheck} onChange={(e) => setHealthcheck(e.target.value)} placeholder="systemctl is-active nginx" /></div>
          <div className="field"><label>{t('risk')}</label>
            <select value={risk} onChange={(e) => setRisk(e.target.value)}>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
              <option value="critical">critical</option>
            </select>
          </div>
        </div>
        {impact && (
          <p className="muted text-xs mt-2">
            {t('impact')} — {t('dependsOn')}: {impact.depends_on.join(', ') || t('none')}
            {' · '}{t('mayAffect')}: {impact.depended_on_by.join(', ') || t('none')}
          </p>
        )}
        <div className="settings-actions">
          <button className="btn" onClick={save}>{editID != null ? t('update') : t('add')}</button>
          {editID != null && <button className="btn secondary" onClick={resetForm}>{t('cancel')}</button>}
        </div>
        {err && <p className="error text-sm mt-2">{err}</p>}
      </div>
      {usageOf && (
        <div className="card mb-4">
          <div className="flex gap-2 items-center mb-2">
            <h3 className="form-section-title flex-1 !mb-0">{t('usage')}: {usageOf.name}</h3>
            <button className="btn secondary" onClick={() => setUsageOf(null)}>{t('cancel')}</button>
          </div>
          {!usageOf.vps.length && <p className="muted text-sm">{t('notAssignedVps')}</p>}
          <ul className="text-sm space-y-1">
            {usageOf.vps.map((v) => (
              <li key={v.id}><Link to={`/vps/${v.id}#expectations`}>{v.name}</Link></li>
            ))}
          </ul>
        </div>
      )}
      <p className="stat-section-label">{t('catalog')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('serviceType')}</th><th>{t('risk')}</th><th>{t('usage')}</th><th>{t('impact')}</th><th>{t('configPaths')}</th><th>{t('healthcheck')}</th><th></th></tr></thead>
          <tbody>
            {rows.map((tpl) => (
              <tr key={tpl.id}>
                <td>{tpl.name}</td>
                <td className="text-sm">{tpl.service_type}</td>
                <td><span className={`badge ${tplRiskBadge(tpl.risk_level)}`}>{tpl.risk_level || '—'}</span></td>
                <td className="font-variant-numeric tabular-nums">
                  {(tpl.usage_count ?? 0) > 0
                    ? <button className="btn secondary" onClick={() => showUsage(tpl)}>{tpl.usage_count}</button>
                    : <span className="muted">0</span>}
                </td>
                <td className="muted text-xs">{tpl.dependencies}</td>
                <td className="muted text-xs">{parseList('', tpl.config_paths || '[]') || '—'}</td>
                <td className="muted text-xs">{tpl.healthcheck || '—'}</td>
                <td className="flex flex-wrap gap-1">
                  <button className="btn secondary" onClick={() => startEdit(tpl)}>{t('edit')}</button>
                  <button className="btn secondary" onClick={async () => {
                    if ((tpl.usage_count ?? 0) > 0 && !confirm(t('confirmDeleteTemplateUsed').replace('{name}', tpl.name).replace('{n}', String(tpl.usage_count)))) return
                    if (!(tpl.usage_count ?? 0) && !confirm(t('confirmDeleteTemplate').replace('{name}', tpl.name))) return
                    await api(`/api/templates/${tpl.id}`, { method: 'DELETE' }); load()
                  }}>{t('delete')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="muted text-sm p-3">{t('emptyList')}</p>}
      </div>
    </div>,
  )
}
export default TemplatesPage
