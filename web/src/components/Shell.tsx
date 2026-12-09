import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { getLocale, setLocale, t, type Locale } from '../i18n'
import { useMe } from '../lib/useMe'

export function Shell({ children }: { children: ReactNode }) {
  const me = useMe()
  const nav = useNavigate()
  const [locale, setLoc] = useState<Locale>(getLocale())
  const lock = useMutation({
    mutationFn: () => api('/api/vault/lock', { method: 'POST' }),
    onSuccess: () => me.refetch(),
  })
  const logout = useMutation({
    mutationFn: () => api('/api/logout', { method: 'POST' }),
    onSuccess: () => nav('/login'),
  })

  if (me.isError) return <Navigate to="/login" replace />
  if (me.isLoading) return <div className="auth-screen muted">{t('loading')}</div>
  if (me.data?.must_change_password) return <Navigate to="/password" replace />

  const vault = me.data?.vault ?? 'locked'
  const switchLang = () => {
    const next: Locale = locale === 'zh-CN' ? 'en-US' : 'zh-CN'
    setLocale(next)
    setLoc(next)
  }

  return (
    <div className="shell">
      <header className="shell-header">
        <Link to="/" className="shell-brand">{t('brand', locale)}</Link>
        <nav className="shell-nav">
          {([
            ['/', t('dashboard', locale), true],
            ['/vps', t('vps', locale), false],
            ['/providers', t('providers', locale), false],
            ['/websites', t('websites', locale), false],
            ['/matrix', t('matrix', locale), false],
            ['/templates', t('templates', locale), false],
            ['/tasks', t('tasks', locale), false],
            ['/scripts', t('scripts', locale), false],
            ['/audit', t('audit', locale), false],
            ['/alerts', t('alerts', locale), false],
            ['/alert-rules', t('alertRules', locale), false],
            ['/backups', t('backups', locale), false],
            ['/settings', t('settings', locale), false],
          ] as [string, string, boolean][]).map(([to, label, end]) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => isActive ? 'is-active' : undefined}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="shell-actions">
          <button className="btn secondary" onClick={switchLang}>{locale === 'zh-CN' ? 'EN' : '中文'}</button>
          <span className="muted">{me.data?.username}</span>
          <span className={`badge ${vault === 'unlocked' ? 'ok' : 'warn'}`}>
            {t('vault', locale)}: {vault === 'expired' ? 'expired' : vault}
          </span>
          {vault === 'unlocked' ? (
            <button className="btn secondary" onClick={() => lock.mutate()}>{t('lock', locale)}</button>
          ) : (
            <Link className="btn secondary" to="/vault">{vault === 'expired' ? 'Re-unlock' : t('unlock', locale)}</Link>
          )}
          <button className="btn secondary" onClick={() => logout.mutate()}>{t('logout', locale)}</button>
        </div>
      </header>
      {vault !== 'unlocked' && (
        <div className="banner">
          <span>{t('vaultBanner', locale)}</span>
          <Link className="btn secondary" to="/vault">{t('unlockVault', locale)}</Link>
        </div>
      )}
      {me.data?.totp_enabled === false && (
        <div className="banner">
          <span>{t('totpBanner', locale)}</span>
          <Link className="btn secondary" to="/settings">{t('enrollTotp', locale)}</Link>
        </div>
      )}
      <main className="shell-main">{children}</main>
    </div>
  )
}
