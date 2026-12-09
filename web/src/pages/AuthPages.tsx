import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { t } from '../i18n'
import { Shell } from '../components/Shell'

export function SetupPage() {
  const nav = useNavigate()
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [totpUrl, setTotpUrl] = useState('')
  const [err, setErr] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      const res = await api<{ totp_url: string }>('/api/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      })
      setTotpUrl(res.totp_url)
    } catch (ex) {
      setErr((ex as Error).message)
    }
  }
  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <h1>{t('brand')}</h1>
        <p className="muted mb-4">Create the admin account. TOTP is mandatory.</p>
        {!totpUrl ? (
          <form onSubmit={submit}>
            <div className="field"><label>{t('username')}</label><input value={username} onChange={(e) => setUsername(e.target.value)} /></div>
            <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} /></div>
            {err && <p className="error">{err}</p>}
            <button className="btn" type="submit">Create admin</button>
          </form>
        ) : (
          <div>
            <p className="mb-2">Scan this TOTP URL in your authenticator, then login:</p>
            <code className="text-xs break-all block mb-4">{totpUrl}</code>
            <button className="btn" onClick={() => nav('/login')}>{t('login')}</button>
          </div>
        )}
      </div>
    </div>
  )
}

export function LoginPage() {
  const nav = useNavigate()
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [totpUrl, setTotpUrl] = useState('')
  const [err, setErr] = useState('')
  const status = useQuery({
    queryKey: ['setup'],
    queryFn: () => api<{ needs_setup: boolean }>('/api/setup/status'),
  })
  if (status.data?.needs_setup) return <Navigate to="/setup" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      const res = await api<{ must_change_password?: boolean }>('/api/login', { method: 'POST', body: JSON.stringify({ username, password, totp }) })
      nav(res.must_change_password ? '/password' : '/')
    } catch (ex) {
      const e2 = ex as Error & { data?: { totp_url?: string; error?: string } }
      if (e2.data?.totp_url) setTotpUrl(e2.data.totp_url)
      setErr(e2.message)
    }
  }
  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <h1>{t('brand')}</h1>
        <p className="muted mb-4">{t('signIn')} — {t('password')} + {t('totp')}</p>
        <form onSubmit={submit}>
          <div className="field"><label>{t('username')}</label><input value={username} onChange={(e) => setUsername(e.target.value)} /></div>
          <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <div className="field"><label>{t('totp')}</label><input value={totp} onChange={(e) => setTotp(e.target.value)} placeholder="6-digit code" /></div>
          {totpUrl && <code className="text-xs break-all block mb-3">{totpUrl}</code>}
          {err && (
            <p className="error mb-2">
              {err === 'vault_locked' ? t('vaultLockedHint') : err}
              {(err.toLowerCase().includes('lock') || err.toLowerCase().includes('too many') || err.toLowerCase().includes('rate')) && (
                <> · <Link to="/settings#locks">{t('locks')}</Link></>
              )}
            </p>
          )}
          <button className="btn" type="submit">{t('login')}</button>
        </form>
      </div>
    </div>
  )
}

export function PasswordPage() {
  const nav = useNavigate()
  const q = useQueryClient()
  const [oldP, setOldP] = useState('')
  const [newP, setNewP] = useState('')
  const [err, setErr] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      await api('/api/password', { method: 'POST', body: JSON.stringify({ old_password: oldP, new_password: newP }) })
      await q.invalidateQueries({ queryKey: ['me'] })
      nav('/')
    } catch (ex) { setErr((ex as Error).message) }
  }
  return (
    <div className="auth-screen">
      <div className="card auth-card">
        <h1>{t('changePassword')}</h1>
        <p className="muted text-sm mb-4">{t('changePasswordHint')}</p>
        <form onSubmit={submit}>
          <div className="field"><label>{t('currentPassword')}</label><input type="password" value={oldP} onChange={(e) => setOldP(e.target.value)} /></div>
          <div className="field"><label>{t('newPassword')}</label><input type="password" value={newP} onChange={(e) => setNewP(e.target.value)} minLength={8} /></div>
          {err && <p className="error mb-2">{err}</p>}
          <button className="btn" type="submit">{t('save')}</button>
        </form>
      </div>
    </div>
  )
}

export function VaultPage() {
  const nav = useNavigate()
  const q = useQueryClient()
  const status = useQuery({
    queryKey: ['vault'],
    queryFn: () => api<{ state: string; initialized: boolean; recovery_ready?: boolean }>('/api/vault/status'),
  })
  const [pw, setPw] = useState('')
  const [recovery, setRecovery] = useState('')
  const [recKey, setRecKey] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [mode, setMode] = useState<'unlock' | 'recover'>('unlock')
  const [err, setErr] = useState('')

  const init = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      const res = await api<{ recovery_key: string }>('/api/vault/init', {
        method: 'POST', body: JSON.stringify({ master_password: pw }),
      })
      setRecovery(res.recovery_key)
      q.invalidateQueries({ queryKey: ['me'] })
      status.refetch()
    } catch (ex) { setErr((ex as Error).message) }
  }
  const unlock = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    try {
      await api('/api/vault/unlock', { method: 'POST', body: JSON.stringify({ master_password: pw }) })
      q.invalidateQueries({ queryKey: ['me'] })
      nav('/')
    } catch (ex) { setErr((ex as Error).message) }
  }
  const recover = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (newPw !== confirmPw) { setErr('password confirmation mismatch'); return }
    try {
      const res = await api<{ recovery_key: string }>('/api/vault/recover', {
        method: 'POST',
        body: JSON.stringify({ recovery_key: recKey, new_password: newPw, confirm_password: confirmPw }),
      })
      setRecovery(res.recovery_key)
      q.invalidateQueries({ queryKey: ['me'] })
      setMode('unlock')
      setRecKey(''); setNewPw(''); setConfirmPw('')
    } catch (ex) { setErr((ex as Error).message) }
  }

  const vaultState = status.data?.state ?? (status.data?.initialized ? 'locked' : 'uninitialized')
  const vaultBadge = vaultState === 'unlocked' ? 'ok' : vaultState === 'expired' ? 'err' : 'warn'
  return (
    <Shell>
      <div className="card max-w-lg">
        <h2 className="text-xl mb-2">{t('vaultTitle')}</h2>
        <div className="vault-state">
          <span className={`badge ${vaultBadge}`}>{vaultState}</span>
          {status.data?.recovery_ready ? <span className="badge ok">recovery ready</span> : status.data?.initialized ? <span className="badge warn">recovery pending</span> : null}
        </div>
        <p className="muted text-sm mb-4">
          Credentials stay encrypted at rest. Panel restarts locked.
          {status.data?.state === 'expired' && ' Auto-lock TTL expired — unlock again.'}
        </p>
        {!status.data?.initialized ? (
          <form onSubmit={init}>
            <div className="field"><label>New master password (min 12)</label>
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={12} /></div>
            {err && <p className="error mb-2">{err}</p>}
            {recovery && (
              <p className="mb-3 text-sm border border-[var(--border)] rounded-[var(--radius)] p-3 bg-[var(--panel-soft)]">
                {t('recoveryKeyOffline')}: <code className="break-all">{recovery}</code>
              </p>
            )}
            <button className="btn" type="submit">{t('vaultInit')}</button>
          </form>
        ) : mode === 'unlock' ? (
          <>
            <form onSubmit={unlock}>
              <div className="field"><label>Master password</label>
                <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
              {err && <p className="error mb-2">{err}</p>}
              {recovery && (
                <p className="mb-3 text-sm border border-[var(--border)] rounded-[var(--radius)] p-3 bg-[var(--panel-soft)]">
                  {t('recoveryKeyOffline')}: <code className="break-all">{recovery}</code>
                </p>
              )}
              <button className="btn" type="submit">{t('unlock')}</button>
            </form>
            <button className="btn secondary mt-3" type="button" onClick={() => { setMode('recover'); setErr(''); setRecovery('') }}>
              {t('vaultRecover')}
            </button>
          </>
        ) : (
          <form onSubmit={recover}>
            <p className="muted text-sm mb-3">
              Use the offline recovery key to set a new master password.
              {!status.data?.recovery_ready && ' (Rotate once while unlocked if recovery was never wrapped.)'}
            </p>
            <div className="field"><label>Recovery key</label>
              <input value={recKey} onChange={(e) => setRecKey(e.target.value)} autoComplete="off" /></div>
            <div className="field"><label>New master password (min 12)</label>
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} minLength={12} /></div>
            <div className="field"><label>Confirm new password</label>
              <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} minLength={12} /></div>
            {err && <p className="error mb-2">{err}</p>}
            {recovery && (
              <p className="mb-3 text-sm border border-[var(--border)] rounded-[var(--radius)] p-3 bg-[var(--panel-soft)]">
                {t('recoveryKeyOffline')}: <code className="break-all">{recovery}</code>
              </p>
            )}
            <div className="settings-actions">
              <button className="btn" type="submit">{t('vaultRecover')}</button>
              <button className="btn secondary" type="button" onClick={() => { setMode('unlock'); setErr('') }}>{t('cancel')}</button>
            </div>
          </form>
        )}
      </div>
    </Shell>
  )
}
