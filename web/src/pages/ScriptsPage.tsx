import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

const SCRIPT_CATEGORIES = [
  'misc', 'ops', 'security', 'maintenance', 'system-init', 'docker-install', 'backup', 'network', 'docker', 'probe',
]

export function ScriptsPage() {
  const nav = useNavigate()
  const [statusFilter, setStatusFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [category, setCategory] = useState('misc')
  const qs = new URLSearchParams()
  if (statusFilter) qs.set('status', statusFilter)
  if (categoryFilter) qs.set('category', categoryFilter)
  const list = useQuery({
    queryKey: ['scripts', statusFilter, categoryFilter],
    queryFn: () => api<{
      id: number; name: string; status: string; risk_level: string; sha256: string
      source?: string; category?: string; version?: string; reviewed_by?: string
    }[]>(`/api/scripts?${qs.toString()}`),
  })
  const categories = useMemo(() => {
    const fromData = new Set(SCRIPT_CATEGORIES)
    for (const s of list.data ?? []) {
      if (s.category) fromData.add(s.category)
    }
    return [...fromData].sort()
  }, [list.data])
  const [name, setName] = useState('')
  const [content, setContent] = useState('#!/bin/sh\necho hello\n')
  const [paramsSchema, setParamsSchema] = useState('[]')
  const [healthcheck, setHealthcheck] = useState('')
  const [rollback, setRollback] = useState('')
  const [allowBatch, setAllowBatch] = useState(false)
  const [sensitive, setSensitive] = useState(false)
  const [allowProduction, setAllowProduction] = useState(false)
  const [importMsg, setImportMsg] = useState('')
  const create = async () => {
    await api('/api/scripts', {
      method: 'POST',
      body: JSON.stringify({
        name, content, risk_level: 'medium', category: category || 'misc',
        params_schema: paramsSchema || '[]', allow_batch: allowBatch, sensitive,
        allow_production: allowProduction,
        healthcheck_content: healthcheck || '',
        rollback_content: rollback || '',
      }),
    })
    list.refetch()
  }
  const importDraft = async (fileContent?: string, fileName?: string) => {
    const bodyContent = fileContent ?? content
    const bodyName = name || fileName?.replace(/\.[^.]+$/, '') || 'imported'
    if (!bodyContent.trim()) { setImportMsg(t('contentRequired')); return }
    try {
      const r = await api<{ script: { id: number }; sha256: string; dangerous: string[]; note: string }>('/api/scripts/import', {
        method: 'POST',
        body: JSON.stringify({
          name: bodyName, content: bodyContent, source: 'import', category: category || 'imported',
        }),
      })
      setImportMsg(`Imported draft sha256=${r.sha256.slice(0, 16)}… ${r.dangerous?.length ? 'warnings: ' + r.dangerous.join(', ') : 'ok'} — ${r.note}`)
      list.refetch()
      if (r.script?.id) nav(`/scripts/${r.script.id}`)
    } catch (ex) { setImportMsg((ex as Error).message) }
  }
  const setScriptStatus = async (id: number, status: string) => {
    await api(`/api/scripts/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) })
    list.refetch()
  }
  const scriptStatusBadge = (st: string) => {
    if (st === 'published' || st === 'approved') return 'ok'
    if (st === 'disabled' || st === 'archived') return 'err'
    if (st === 'review' || st === 'draft') return 'warn'
    return ''
  }
  const scriptRiskBadge = (r: string) => (r === 'high' || r === 'critical' ? 'err' : r === 'medium' ? 'warn' : '')

  return (
    <Shell>
      <div className="page-toolbar">
        <h2 className="text-xl">{t('scripts')}</h2>
        <select className="field" style={{ width: 140 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{t('allStatus')}</option>
          <option value="draft">draft</option>
          <option value="review">review</option>
          <option value="approved">approved</option>
          <option value="published">published</option>
          <option value="disabled">disabled</option>
          <option value="archived">archived</option>
        </select>
        <select className="field" style={{ width: 160 }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">{t('filterAll')}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="card mb-4">
        <h3 className="form-section-title">{t('newScript')}</h3>
        <div className="field"><label>{t('name')}</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field">
          <label>{t('category')}</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="field"><label>{t('content')}</label><textarea rows={6} value={content} onChange={(e) => setContent(e.target.value)} /></div>
        <div className="field"><label>{t('healthcheckOptional')}</label><textarea rows={2} value={healthcheck} onChange={(e) => setHealthcheck(e.target.value)} placeholder="#!/bin/sh&#10;exit 0" /></div>
        <div className="field"><label>{t('rollbackOptional')}</label><textarea rows={2} value={rollback} onChange={(e) => setRollback(e.target.value)} /></div>
        <div className="field"><label>{t('paramsSchemaJSON')}</label><input value={paramsSchema} onChange={(e) => setParamsSchema(e.target.value)} placeholder='[{"name":"MSG","required":true}]' /></div>
        <label className="check-row">
          <input type="checkbox" checked={allowBatch} onChange={(e) => setAllowBatch(e.target.checked)} /> {t('allowBatchOpt')}
        </label>
        <label className="check-row">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> {t('sensitiveOpt')}
        </label>
        <label className="check-row">
          <input type="checkbox" checked={allowProduction} onChange={(e) => setAllowProduction(e.target.checked)} /> {t('allowProdOpt')}
        </label>
        <div className="settings-actions">
          <button className="btn" onClick={create}>{t('createDraft')}</button>
          <button className="btn secondary" onClick={() => importDraft()}>{t('importAsDraft')}</button>
          <label className="btn secondary">
            {t('importFile')}
            <input className="hidden" type="file" accept=".sh,.bash,.txt,text/*" onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const text = await file.text()
              setContent(text)
              if (!name) setName(file.name.replace(/\.[^.]+$/, ''))
              await importDraft(text, file.name)
            }} />
          </label>
        </div>
        {importMsg && <p className="muted text-sm mt-2">{importMsg}</p>}
      </div>
      <p className="stat-section-label">{t('scriptCatalog')}</p>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('name')}</th><th>{t('category')}</th><th>{t('verShort')}</th><th>{t('status')}</th><th>{t('reviewer')}</th><th>{t('risk')}</th><th>SHA256</th><th></th></tr></thead>
          <tbody>
            {(list.data ?? []).map((s) => (
              <tr key={s.id}>
                <td><Link to={`/scripts/${s.id}`}>{s.name}</Link></td>
                <td className="muted text-sm">{s.category || '—'}</td>
                <td className="text-xs muted">{s.version || '—'}</td>
                <td><span className={`badge ${scriptStatusBadge(s.status)}`}>{s.status}</span></td>
                <td className="text-xs muted">{s.reviewed_by || '—'}</td>
                <td><span className={`badge ${scriptRiskBadge(s.risk_level)}`}>{s.risk_level}</span></td>
                <td className="text-xs muted"><code>{s.sha256.slice(0, 12)}</code></td>
                <td className="flex flex-wrap gap-1">
                  {s.status === 'draft' && <button className="btn secondary" onClick={() => setScriptStatus(s.id, 'review')}>{t('submitReview')}</button>}
                  {(s.status === 'draft' || s.status === 'review') && <button className="btn secondary" onClick={() => setScriptStatus(s.id, 'approved')}>{t('approve')}</button>}
                  {s.status === 'approved' && <button className="btn secondary" onClick={() => setScriptStatus(s.id, 'published')}>{t('publish')}</button>}
                  {(s.status === 'published' || s.status === 'approved') && <button className="btn secondary" onClick={() => setScriptStatus(s.id, 'disabled')}>{t('disable')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.isLoading && !(list.data ?? []).length && <p className="muted text-sm p-3">{t('emptyScripts')}</p>}
      </div>
    </Shell>
  )
}
export default ScriptsPage
