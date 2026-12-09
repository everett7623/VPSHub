import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { api } from '../api'
import { csrf } from '../lib/opsActions'

export function WebSSH({ id, enabled }: { id: string; enabled: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const [scripts, setScripts] = useState<{ id: number; name: string; status: string }[]>([])
  const [scriptId, setScriptId] = useState('')
  const [snipMsg, setSnipMsg] = useState('')
  useEffect(() => {
    if (!enabled) return
    Promise.all([
      api<{ id: number; name: string; status: string }[]>('/api/scripts?status=approved'),
      api<{ id: number; name: string; status: string }[]>('/api/scripts?status=published'),
    ]).then(([a, p]) => {
      const map = new Map<number, { id: number; name: string; status: string }>()
      for (const s of [...(a ?? []), ...(p ?? [])]) map.set(s.id, s)
      setScripts([...map.values()])
    }).catch(() => setScripts([]))
  }, [enabled])
  if (!enabled) return null
  const sendSnippet = async () => {
    const sid = parseInt(scriptId, 10)
    if (!sid || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setSnipMsg('connect first and pick an approved script')
      return
    }
    try {
      const res = await api<{ content: string; name: string }>(`/api/vps/${id}/webssh/snippet`, {
        method: 'POST', body: JSON.stringify({ script_id: sid }),
      })
      wsRef.current.send(res.content)
      if (!res.content.endsWith('\n')) wsRef.current.send('\n')
      setSnipMsg(`sent ${res.name}`)
    } catch (ex) { setSnipMsg((ex as Error).message) }
  }
  return (
    <div className="card mt-4">
      <h3 className="mb-2">WebSSH</h3>
      <button className="btn mb-2" onClick={() => {
        if (!ref.current) return
        ref.current.innerHTML = ''
        if (wsRef.current) { try { wsRef.current.close() } catch { /* ignore */ } }
        const term = new Terminal({ cursorBlink: true, fontSize: 13 })
        const fit = new FitAddon()
        term.loadAddon(fit)
        term.open(ref.current)
        fit.fit()
        const proto = location.protocol === 'https:' ? 'wss' : 'ws'
        const ws = new WebSocket(`${proto}://${location.host}/api/vps/${id}/webssh`)
        ws.binaryType = 'arraybuffer'
        wsRef.current = ws
        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') term.write(ev.data)
          else term.write(new Uint8Array(ev.data as ArrayBuffer))
        }
        term.onData((d) => { if (ws.readyState === WebSocket.OPEN) ws.send(d) })
      }}>Connect</button>
      <div className="flex gap-2 mb-2 items-end flex-wrap">
        <div className="field !mb-0"><label>Approved snippet</label>
          <select value={scriptId} onChange={(e) => setScriptId(e.target.value)}>
            <option value="">—</option>
            {scripts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <button className="btn secondary" onClick={sendSnippet}>Send to terminal</button>
      </div>
      {snipMsg && <p className="muted text-sm mb-2">{snipMsg}</p>}
      <div ref={ref} className="h-80 bg-black" />
      <p className="muted text-xs mt-1">csrf {csrf() ? 'ok' : 'missing'} · only approved scripts · no passwords</p>
    </div>
  )
}
export default WebSSH
