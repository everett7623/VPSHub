import { api, formatApiError } from '../api'
import { t } from '../i18n'

export type Template = {
  id: number; name: string; service_type: string; dependencies: string; risk_level: string
  healthcheck?: string; config_paths?: string
}

export type Gap = {
  template: string; service_type: string; actual: string; dependencies: string
  config_paths?: string; depends_on?: string[]; depended_on_by?: string[]; template_id?: number
}

export type CheckupFinding = {
  id: string; area: string; severity: string; title: string; detail?: string; action?: string
}

export function csrf(): string {
  const m = document.cookie.match(/(?:^|; )csrf_token=([^;]*)/)
  return m ? decodeURIComponent(m[1]) : ''
}

export function errText(ex: unknown): string {
  const m = formatApiError(ex)
  return m === 'vault_locked' ? t('vaultLockedHint') : m
}

export async function decideTask(
  id: string,
  action: 'approve' | 'reject',
  opts: { outside?: boolean; confirm_danger?: boolean; confirm_disable_password?: boolean } = {},
): Promise<void> {
  if (action === 'reject') {
    await api(`/api/tasks/${id}/reject`, { method: 'POST', body: '{}' })
    return
  }
  try {
    await api(`/api/tasks/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({
        confirm: true,
        confirm_outside_window: !!opts.outside,
        confirm_danger: !!opts.confirm_danger,
        confirm_disable_password: !!opts.confirm_disable_password,
      }),
    })
  } catch (ex) {
    const e = ex as Error & { status?: number; data?: { error?: string; vps?: string } }
    const vps = e.data?.vps ? ` (${e.data.vps})` : ''
    if (e.status === 409 && e.data?.error === 'outside_maintenance_window' && !opts.outside
      && confirm(`${t('outsideWindow')}${vps}`)) {
      await decideTask(id, 'approve', { ...opts, outside: true })
      return
    }
    if (!opts.confirm_danger && (e.message.includes('confirm_danger') || e.data?.error?.includes('confirm_danger'))
      && confirm(`This task removes data${vps}. Approve anyway?`)) {
      await decideTask(id, 'approve', { ...opts, confirm_danger: true })
      return
    }
    if (!opts.confirm_disable_password && (e.message.includes('confirm_disable_password') || e.data?.error?.includes('confirm_disable_password'))
      && confirm(`Approve disabling SSH password login${vps}?`)) {
      await decideTask(id, 'approve', { ...opts, confirm_disable_password: true })
      return
    }
    throw e
  }
}
