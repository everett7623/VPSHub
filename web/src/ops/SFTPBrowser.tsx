import { useEffect, useState } from 'react'
import { api, apiUrl } from '../api'
import type { VPS } from '../api'
import { t } from '../i18n'

export function SFTPBrowser({ id }: { id: string }) {
  const [path, setPath] = useState('.')
  const [entries, setEntries] = useState<{ name: string; size: number; is_dir: boolean }[]>([])
  const [err, setErr] = useState('')
  const [textPath, setTextPath] = useState('')
  const [text, setText] = useState('')
  const [hosts, setHosts] = useState<VPS[]>([])
  const [targets, setTargets] = useState<number[]>([])
  const [distPath, setDistPath] = useState('')
  const [distMsg, setDistMsg] = useState('')
  const [hookId, setHookId] = useState('')
  const [deleteAfterHook, setDeleteAfterHook] = useState(false)
  useEffect(() => { api<VPS[]>('/api/vps').then(setHosts).catch(() => setHosts([])) }, [])
  const load = async (p = path) => {
    setErr('')
    try {
      const res = await api<{ entries: { name: string; size: number; is_dir: boolean }[] }>(`/api/vps/${id}/sftp?path=${encodeURIComponent(p)}`)
      setEntries(res.entries ?? [])
    } catch (ex) { setErr((ex as Error).message) }
  }
  return (
    <div className="card mt-4">
      <h3 className="mb-2">SFTP</h3>
      <div className="flex gap-2 mb-2">
        <input value={path} onChange={(e) => setPath(e.target.value)} />
        <button className="btn secondary" onClick={() => load()}>{t('sftpList')}</button>
      </div>
      {err && <p className="error text-sm">{err}</p>}
      <ul className="text-sm">
        {entries.map((e) => (
          <li key={e.name} className="flex gap-2 py-1">
            <button className="text-left flex-1" onClick={() => { if (e.is_dir) { const next = path === '.' ? e.name : `${path}/${e.name}`; setPath(next); load(next) } }}>
              {e.is_dir ? 'dir' : 'file'} {e.name}
            </button>
            {!e.is_dir && <button onClick={async () => {
              const p = path === '.' ? e.name : `${path}/${e.name}`
              try {
                const res = await api<{ content: string }>(`/api/vps/${id}/sftp/text?path=${encodeURIComponent(p)}`)
                setTextPath(p)
                setDistPath(p)
                setText(res.content)
              } catch (ex) { setErr((ex as Error).message) }
            }}>{t('sftpView')}</button>}
            {!e.is_dir && <a href={apiUrl(`/api/vps/${id}/sftp/download?path=${encodeURIComponent(path === '.' ? e.name : `${path}/${e.name}`)}`)}>{t('download')}</a>}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2 items-end">
        <div className="field !mb-0"><label>{t('sftpHookId')}</label><input value={hookId} onChange={(e) => setHookId(e.target.value)} placeholder="optional" /></div>
        <label className="text-sm flex gap-1 items-center"><input type="checkbox" checked={deleteAfterHook} onChange={(e) => setDeleteAfterHook(e.target.checked)} />{t('sftpDeleteAfterHook')}</label>
      </div>
      <input className="mt-2" type="file" onChange={async (ev) => {
        const file = ev.target.files?.[0]
        if (!file) return
        if (hookId && !confirm(`Upload and run approved hook #${hookId}?`)) return
        const body = new FormData()
        body.append('file', file)
        body.append('path', path === '.' ? file.name : `${path}/${file.name}`)
        if (hookId) {
          body.append('hook_script_id', hookId)
          body.append('confirm', 'true')
          if (deleteAfterHook) body.append('delete_after_hook', 'true')
        }
        try {
          const res = await api<{ ok: boolean; sha256?: string; hook_error?: string; deleted_after_hook?: boolean }>(`/api/vps/${id}/sftp`, { method: 'POST', body })
          setErr(res.hook_error ? `uploaded; hook: ${res.hook_error}` : '')
          if (res.deleted_after_hook) setDistMsg('deleted after hook')
        } catch (ex) { setErr((ex as Error).message) }
        load()
      }} />
      {textPath && (
        <div className="mt-3">
          <p className="text-sm mb-1">{textPath}</p>
          <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn mt-2" onClick={async () => {
            if (!confirm(`Write ${textPath}?`)) return
            try {
              await api(`/api/vps/${id}/sftp/text`, { method: 'PUT', body: JSON.stringify({ path: textPath, content: text, confirm: true }) })
              setErr('')
              load()
            } catch (ex) { setErr((ex as Error).message) }
          }}>{t('sftpSaveText')}</button>
        </div>
      )}
      <div className="mt-3">
        <p className="text-sm mb-1">{t('sftpDistributeHint')}</p>
        <input className="mb-2" value={distPath} onChange={(e) => setDistPath(e.target.value)} placeholder="source path" />
        <select multiple className="min-h-24 mb-2" value={targets.map(String)} onChange={(e) => setTargets([...e.target.selectedOptions].map((o) => Number(o.value)))}>
          {hosts.filter((h) => String(h.id) !== id).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <button className="btn secondary" disabled={!distPath || !targets.length} onClick={async () => {
          if (!confirm(`Copy ${distPath} to ${targets.length} hosts?`)) return
          setDistMsg('')
          try {
            const res = await api<{ sha256: string }>(`/api/sftp/distribute`, {
              method: 'POST',
              body: JSON.stringify({
                source_vps_id: Number(id),
                source_path: distPath,
                dest_path: distPath,
                vps_ids: targets,
                confirm: true,
              }),
            })
            setDistMsg(`sha256 ${res.sha256}`)
          } catch (ex) { setDistMsg((ex as Error).message) }
        }}>{t('sftpDistribute')}</button>
        {distMsg && <p className="muted text-sm mt-1">{distMsg}</p>}
      </div>
    </div>
  )
}

export default SFTPBrowser
