import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { VPS } from '../api'
import { t } from '../i18n'
import { errText } from '../lib/opsActions'
import type { Gap, Template } from '../lib/opsActions'

type MaintWin = { weekdays: number[]; start: string; end: string }

const WEEKDAYS = [
  { d: 0, label: 'Sun' }, { d: 1, label: 'Mon' }, { d: 2, label: 'Tue' },
  { d: 3, label: 'Wed' }, { d: 4, label: 'Thu' }, { d: 5, label: 'Fri' }, { d: 6, label: 'Sat' },
]

/** Visual editor for maintenance_windows JSON. Empty list = always allowed. */
export function MaintenanceWindowsEditor({ value, onChange }: { value: string; onChange: (json: string) => void }) {
  const wins = useMemo<MaintWin[]>(() => {
    try {
      const v = JSON.parse(value || '[]')
      return Array.isArray(v) ? v.map((w) => ({
        weekdays: Array.isArray(w.weekdays) ? w.weekdays.map(Number) : [],
        start: w.start || '03:00',
        end: w.end || '05:00',
      })) : []
    } catch { return [] }
  }, [value])
  const emit = (next: MaintWin[]) => {
    onChange(JSON.stringify(next))
  }
  const toggleDay = (i: number, d: number) => {
    const next = wins.map((w, idx) => {
      if (idx !== i) return w
      const has = w.weekdays.includes(d)
      return { ...w, weekdays: has ? w.weekdays.filter((x) => x !== d) : [...w.weekdays, d].sort() }
    })
    emit(next)
  }
  return (
    <div className="space-y-2">
      <p className="muted text-xs">Empty = high-risk work always allowed. Otherwise only listed windows.</p>
      {wins.map((w, i) => (
        <div key={i} className="border border-[var(--border)] rounded p-2 text-sm">
          <div className="flex flex-wrap gap-2 mb-2">
            {WEEKDAYS.map(({ d, label }) => (
              <label key={d} className="flex items-center gap-1">
                <input type="checkbox" checked={w.weekdays.includes(d)} onChange={() => toggleDay(i, d)} />
                {label}
              </label>
            ))}
          </div>
          <div className="flex gap-2 items-center">
            <input type="time" value={w.start} onChange={(e) => {
              const next = [...wins]; next[i] = { ...w, start: e.target.value }; emit(next)
            }} />
            <span>–</span>
            <input type="time" value={w.end} onChange={(e) => {
              const next = [...wins]; next[i] = { ...w, end: e.target.value }; emit(next)
            }} />
            <button type="button" className="btn secondary" onClick={() => emit(wins.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
      <button type="button" className="btn secondary" onClick={() => emit([...wins, { weekdays: [0], start: '03:00', end: '05:00' }])}>
        Add window
      </button>
    </div>
  )
}

export function ChangeSnapshots({ id }: { id: string }) {
  const [changes, setChanges] = useState<{ field: string; before: string; after: string }[]>([])
  const [snaps, setSnaps] = useState<{ id: number; task_id?: string; phase: string; created_at: string }[]>([])
  const [selectedTask, setSelectedTask] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback((taskID = '') => {
    const q = taskID ? `?task_id=${encodeURIComponent(taskID)}` : ''
    api<{ changes: { field: string; before: string; after: string }[]; snapshots: { id: number; task_id?: string; phase: string; created_at: string }[] }>(`/api/vps/${id}/changes${q}`)
      .then((res) => { setChanges(res.changes ?? []); setSnaps(res.snapshots ?? []); setErr('') })
      .catch((ex) => setErr((ex as Error).message))
  }, [id])
  useEffect(() => { load(selectedTask) }, [load, selectedTask])
  return (
    <div className="card mt-4">
      <h3 className="mb-2">{t('upgradeSnapshots')}</h3>
      <p className="muted text-sm mb-2">Before/after scan diffs from upgrade and sysupgrade tasks. Click a task row to compare that pair.</p>
      {err && <p className="error text-sm">{err}</p>}
      {!snaps.length && !err && <p className="muted text-sm">No snapshots yet — run an upgrade/sysupgrade task.</p>}
      {!!snaps.length && (
        <table className="table mb-3">
          <thead><tr><th>Phase</th><th>When</th><th>Task</th></tr></thead>
          <tbody>
            {snaps.map((s) => (
              <tr
                key={s.id}
                className={s.task_id && selectedTask === s.task_id ? 'warn' : undefined}
                style={s.task_id ? { cursor: 'pointer' } : undefined}
                onClick={() => { if (s.task_id) setSelectedTask((cur) => cur === s.task_id ? '' : s.task_id!) }}
              >
                <td>{s.phase}</td>
                <td className="text-xs muted">{s.created_at}</td>
                <td>{s.task_id ? <Link to={`/tasks/${s.task_id}`} onClick={(e) => e.stopPropagation()}>{s.task_id.slice(0, 8)}</Link> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {selectedTask && <p className="muted text-xs mb-2">Diff for task {selectedTask.slice(0, 8)}… <button className="btn secondary" onClick={() => setSelectedTask('')}>Latest</button></p>}
      {!!changes.length && (
        <table className="table">
          <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.field} className="warn"><td>{c.field}</td><td className="text-xs break-all">{c.before}</td><td className="text-xs break-all">{c.after}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {!!snaps.length && !changes.length && <p className="muted text-sm">Selected before/after pair has no field deltas.</p>}
    </div>
  )
}

function Sparkline({ values, maxHint }: { values: number[]; maxHint?: number }) {
  if (values.length < 2) return <span className="muted text-xs">—</span>
  const w = 120
  const h = 28
  const max = Math.max(maxHint ?? 0, ...values, 1)
  const min = Math.min(0, ...values)
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w
    const y = h - ((v - min) / span) * (h - 2) - 1
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  return (
    <svg width={w} height={h} className="block" aria-hidden>
      <polyline fill="none" stroke="var(--accent, #3b82f6)" strokeWidth="1.5" points={pts} />
    </svg>
  )
}

export function MetricsHistory({ id, refresh = 0 }: { id: string; refresh?: number }) {
  type Point = {
    created_at: string
    disk_used_pct?: number
    mem_used_pct?: number
    load_1?: number
    security_updates?: number
    cert_not_after?: number
  }
  const [points, setPoints] = useState<Point[]>([])
  const [limit, setLimit] = useState(50)
  const [err, setErr] = useState('')
  const load = useCallback(() => {
    api<{ points: Point[] }>(`/api/vps/${id}/metrics?limit=${limit}`)
      .then((res) => { setPoints(res.points ?? []); setErr('') })
      .catch((ex) => setErr((ex as Error).message))
  }, [id, limit])
  useEffect(() => { load() }, [load, refresh])
  const fmt = (n?: number) => (n == null ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(1))
  const chrono = [...points].reverse()
  const series = (key: 'disk_used_pct' | 'mem_used_pct' | 'load_1') =>
    chrono.map((p) => p[key]).filter((n): n is number => n != null)
  const latest = points[0]
  const prev = points[1]
  const delta = (a?: number, b?: number) => {
    if (a == null || b == null) return ''
    const d = a - b
    if (Math.abs(d) < 0.05) return ''
    return d > 0 ? `↑${d.toFixed(1)}` : `↓${Math.abs(d).toFixed(1)}`
  }
  return (
    <div className="card mt-4">
      <div className="flex flex-wrap gap-2 items-center mb-2">
        <h3 className="flex-1">{t('metrics')}</h3>
        <select className="field !mb-0" style={{ width: 88 }} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
          <option value={25}>25</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
        <button className="btn secondary" onClick={load}>Refresh</button>
      </div>
      {err && <p className="error text-sm">{err}</p>}
      {!points.length && !err && <p className="muted text-sm">No scan samples yet — run a scan on this VPS.</p>}
      {!!points.length && (
        <>
          <div className="grid md:grid-cols-3 gap-3 mb-3 text-sm">
            <div>
              <div className="muted text-xs mb-1">Disk % {delta(latest?.disk_used_pct, prev?.disk_used_pct)}</div>
              <Sparkline values={series('disk_used_pct')} maxHint={100} />
            </div>
            <div>
              <div className="muted text-xs mb-1">Mem % {delta(latest?.mem_used_pct, prev?.mem_used_pct)}</div>
              <Sparkline values={series('mem_used_pct')} maxHint={100} />
            </div>
            <div>
              <div className="muted text-xs mb-1">Load {delta(latest?.load_1, prev?.load_1)}</div>
              <Sparkline values={series('load_1')} />
            </div>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>Time</th><th>Disk %</th><th>Mem %</th><th>Load</th><th>Sec updates</th><th>Cert exp</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.created_at}>
                  <td className="text-xs whitespace-nowrap">{p.created_at}</td>
                  <td>{fmt(p.disk_used_pct)}</td>
                  <td>{fmt(p.mem_used_pct)}</td>
                  <td>{fmt(p.load_1)}</td>
                  <td>{fmt(p.security_updates)}</td>
                  <td className="text-xs">{p.cert_not_after ? new Date(p.cert_not_after * 1000).toISOString().slice(0, 10) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

export function ScanDiff({ id, refresh = 0 }: { id: string; refresh?: number }) {
  const [changes, setChanges] = useState<{ field: string; before: string; after: string }[]>([])
  const [note, setNote] = useState('')
  const [beforeAt, setBeforeAt] = useState('')
  const [afterAt, setAfterAt] = useState('')
  useEffect(() => {
    api<{
      changes: { field: string; before: string; after: string }[]
      note?: string; before?: string; after?: string
    }>(`/api/vps/${id}/diff`)
      .then((res) => {
        setChanges(res.changes ?? [])
        setNote(res.note ?? '')
        setBeforeAt(res.before ? String(res.before) : '')
        setAfterAt(res.after ? String(res.after) : '')
      })
      .catch((ex) => setNote((ex as Error).message))
  }, [id, refresh])
  return (
    <div className="card mt-4">
      <h3 className="mb-2">{t('scanDiff')}</h3>
      {(beforeAt || afterAt) && (
        <p className="muted text-xs mb-2">
          {beforeAt ? new Date(beforeAt).toLocaleString() : '—'}
          {' → '}
          {afterAt ? new Date(afterAt).toLocaleString() : '—'}
        </p>
      )}
      {note && <p className="muted text-sm">{note === 'need two scans' ? t('needTwoScans') : note}</p>}
      {!changes.length && !note && <p className="muted text-sm">No field changes between last two scans.</p>}
      {!!changes.length && (
        <table className="table">
          <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.field} className="warn">
                <td>{c.field}</td>
                <td className="text-xs">{c.before}</td>
                <td className="text-xs">{c.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function ExpectationsPanel({ id }: { id: string }) {
  const [all, setAll] = useState<Template[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [gaps, setGaps] = useState<Gap[]>([])
  const [msg, setMsg] = useState('')
  const [saved, setSaved] = useState(false)
  const load = useCallback(async () => {
    const [templates, exp] = await Promise.all([
      api<Template[]>('/api/templates'),
      api<{ assigned: Template[]; gaps: Gap[] }>(`/api/vps/${id}/expectations`),
    ])
    setAll(templates ?? [])
    setPicked((exp.assigned ?? []).map((tpl) => tpl.id))
    setGaps(exp.gaps ?? [])
  }, [id])
  useEffect(() => {
    let active = true
    Promise.all([
      api<Template[]>('/api/templates'),
      api<{ assigned: Template[]; gaps: Gap[] }>(`/api/vps/${id}/expectations`),
    ]).then(([templates, exp]) => {
      if (!active) return
      setAll(templates ?? [])
      setPicked((exp.assigned ?? []).map((tpl) => tpl.id))
      setGaps(exp.gaps ?? [])
    }).catch((ex) => { if (active) setMsg(errText(ex)) })
    return () => { active = false }
  }, [id])
  const toggle = (tid: number) => setPicked((cur) => cur.includes(tid) ? cur.filter((x) => x !== tid) : [...cur, tid])
  const save = async () => {
    setMsg('')
    setSaved(false)
    try {
      await api(`/api/vps/${id}/expectations`, { method: 'PUT', body: JSON.stringify({ template_ids: picked }) })
      await load()
      setSaved(true)
    } catch (ex) { setMsg(errText(ex)) }
  }
  const pathsLabel = (raw?: string) => {
    try {
      const arr = JSON.parse(raw || '[]') as string[]
      return Array.isArray(arr) && arr.length ? arr.join(', ') : ''
    } catch { return '' }
  }
  return (
    <div className="card mt-4" id="expectations">
      <div className="page-toolbar !mb-3">
        <h3 className="form-section-title !mb-0">{t('expectedServices')}</h3>
        <span className="badge">{t('assigned')} {picked.length}</span>
        {gaps.length ? <span className="badge warn">{t('gaps')} {gaps.length}</span> : null}
        <button className="btn secondary" onClick={save}>{t('saveExpectations')}</button>
      </div>
      <div className="space-y-1 mb-2">
        {all.map((tpl) => (
          <label key={tpl.id} className="check-row">
            <input type="checkbox" checked={picked.includes(tpl.id)} onChange={() => toggle(tpl.id)} />
            <span>{tpl.name}</span>
            <span className="badge">{tpl.service_type}</span>
            {pathsLabel(tpl.config_paths) && <span className="muted text-xs">· {pathsLabel(tpl.config_paths)}</span>}
          </label>
        ))}
      </div>
      {!all.length && (
        <p className="muted text-sm mb-2">
          {t('noTemplates')} <Link to="/templates">{t('templates')}</Link>
        </p>
      )}
      {!!gaps.length && (
        <div className="ops-soft mt-2">
          <p className="stat-section-label">{t('expectationGaps')}</p>
          {gaps.map((g) => (
            <div key={g.template} className="ops-service-row !items-start">
              <div className="flex-1 min-w-0 text-sm">
                <p className="mb-0.5"><span className="badge err">{g.template}</span> {g.actual}</p>
                <p className="muted text-xs mb-0">
                  {t('dependsOn')}: {(g.depends_on?.length ? g.depends_on : []).join(', ') || '—'}
                  {' · '}{t('mayAffect')}: {(g.depended_on_by?.length ? g.depended_on_by : []).join(', ') || '—'}
                </p>
                {pathsLabel(g.config_paths) && <p className="muted text-xs mb-0">{t('configPaths')}: {pathsLabel(g.config_paths)}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
      {saved && !msg && <p className="muted text-sm mt-2"><span className="badge ok">{t('save')}</span></p>}
      {msg && <p className="error text-sm mt-2">{msg}</p>}
    </div>
  )
}

export function DisablePasswordButton({ id }: { id: string }) {
  const [msg, setMsg] = useState('')
  const run = async (outside = false) => {
    if (!outside) {
      if (!confirm('Disable SSH password login on this host?')) return
      if (!confirm('sshd_config will be backed up, then PasswordAuthentication will be set to no. Continue?')) return
    }
    try {
      const t = await api<{ id: string }>(`/api/vps/${id}/sshd/disable-password`, {
        method: 'POST',
        body: JSON.stringify({ confirm: true, confirm_disable_password: true, confirm_outside_window: outside }),
      })
      setMsg(t.id)
    } catch (ex) {
      const e = ex as Error & { status?: number }
      if (e.status === 409 && !outside && confirm('Outside maintenance window. Run anyway?')) {
        await run(true)
        return
      }
      setMsg(e.message)
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn secondary" onClick={() => run(false)}>Disable SSH password</button>
      {msg.includes('-') ? <Link className="text-sm" to={`/tasks/${msg}`}>{msg.slice(0, 8)}</Link> : msg && <span className="error text-sm">{msg}</span>}
    </span>
  )
}

export function VPSPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [list, setList] = useState<VPS[]>([])
  useEffect(() => { api<VPS[]>('/api/vps').then(setList).catch(() => setList([])) }, [])
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">none</option>
      {list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
  )
}
