import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Suspense, lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { BASE_PATH, apiUrl } from './api'
import { Shell } from './components/Shell'
import { t } from './i18n'
import './index.css'

const qc = new QueryClient()

// Warm CSRF cookie on load (server-panel pattern)
fetch(apiUrl('/api/setup/status'), { credentials: 'include' }).catch(() => {})

const SetupPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.SetupPage })))
const LoginPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })))
const PasswordPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.PasswordPage })))
const VaultPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.VaultPage })))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const VPSList = lazy(() => import('./pages/VPSPages').then((m) => ({ default: m.VPSList })))
const VPSNew = lazy(() => import('./pages/VPSPages').then((m) => ({ default: m.VPSNew })))
const VPSDetail = lazy(() => import('./pages/VPSPages').then((m) => ({ default: m.VPSDetail })))
const VPSEdit = lazy(() => import('./pages/VPSPages').then((m) => ({ default: m.VPSEdit })))
const ProvidersPage = lazy(() => import('./pages/InventoryPages').then((m) => ({ default: m.ProvidersPage })))
const WebsitesPage = lazy(() => import('./pages/InventoryPages').then((m) => ({ default: m.WebsitesPage })))
const MatrixPage = lazy(() => import('./pages/MatrixPage'))
const TemplatesPage = lazy(() => import('./ops/TemplatesPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const TaskDetailPage = lazy(() => import('./ops/TaskDetailPage'))
const ScriptsPage = lazy(() => import('./pages/ScriptsPage'))
const ScriptDetailPage = lazy(() => import('./ops/ScriptDetailPage'))
const AuditPage = lazy(() => import('./pages/AuditPage'))
const AlertsPage = lazy(() => import('./pages/OpsAdminPages').then((m) => ({ default: m.AlertsPage })))
const AlertRulesPage = lazy(() => import('./ops/AlertRulesPage'))
const BackupsPage = lazy(() => import('./pages/OpsAdminPages').then((m) => ({ default: m.BackupsPage })))
const SettingsPage = lazy(() => import('./pages/OpsAdminPages').then((m) => ({ default: m.SettingsPage })))

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter basename={BASE_PATH || undefined}>
        <Suspense fallback={<div className="auth-screen muted">{t('loading')}</div>}>
          <Routes>
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/password" element={<PasswordPage />} />
            <Route path="/vault" element={<VaultPage />} />
            <Route path="/" element={<DashboardPage />} />
            <Route path="/vps" element={<VPSList />} />
            <Route path="/vps/new" element={<VPSNew />} />
            <Route path="/vps/:id" element={<VPSDetail />} />
            <Route path="/vps/:id/edit" element={<VPSEdit />} />
            <Route path="/providers" element={<ProvidersPage />} />
            <Route path="/websites" element={<WebsitesPage />} />
            <Route path="/matrix" element={<MatrixPage />} />
            <Route path="/templates" element={<TemplatesPage shell={(n) => <Shell>{n}</Shell>} />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/tasks/:id" element={<TaskDetailPage shell={(n) => <Shell>{n}</Shell>} />} />
            <Route path="/scripts" element={<ScriptsPage />} />
            <Route path="/scripts/:id" element={<ScriptDetailPage shell={(n) => <Shell>{n}</Shell>} />} />
            <Route path="/audit" element={<AuditPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/alert-rules" element={<AlertRulesPage shell={(n) => <Shell>{n}</Shell>} />} />
            <Route path="/backups" element={<BackupsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
