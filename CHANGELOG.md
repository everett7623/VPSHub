# Changelog

All notable changes to VPSHub are documented in this file.

## Unreleased (v0.2.0-beta.2)

### Polish & CI
- Complete bilingual (`zh-CN` / `en-US`) coverage across all frontend pages and ops components, enforced at compile time via `Record<MsgKey, string>` in `web/src/i18n.ts`.
- Fix remaining `base_path` URL leaks in browser history filter updates (`window.history.replaceState`) and session-revocation redirects (`location.href`).
- Fix `Sparkline` fallback accent color to Harbor Teal (`#0f766e`) per `DESIGN.md` and keep `web/dist/.gitkeep` newline consistent across builds.
- Upgrade GitHub Actions (`actions/checkout@v7`, `actions/setup-go@v7`, `actions/setup-node@v7`) to eliminate Node.js 20 deprecation notices and add tag-triggered `.github/workflows/release.yml` for automated multi-arch Linux releases.

## v0.2.0-beta.1 (2026-12)

### Security & Reliability
- Redact `*url.Error` URLs in alert notification failure logs so Telegram bot tokens and Webhook secret URLs never leak to logs; guard against malformed alert URLs.
- Serialize `audit_logs` hash-chain appends with mutex + SQLite transaction to eliminate concurrent hash-chain fractures.
- Switch encrypted panel backups to SQLite `VACUUM INTO` consistent snapshots (including WAL frames) and clear stale `-wal`/`-shm` sidecars during `vpshub restore-db`.
- Fix `ConsumeViewToken` SQL (`SELECT 1 ... expires_at > ?`) and enforce global 5-failure stop-loss across IPs.
- Enforce `task_prod_concurrency` semaphore for production targets in the task worker.
- Atomically re-encrypt all 4 vault-protected tables (`credentials`, `providers`, `websites`, `vps`) plus `vault_meta` inside one SQLite transaction during master-key rotation and recovery.
- Verify script content SHA256 before execution in `scripts.CanExecute`.
- Upgrade Go toolchain to `1.26.11` and `github.com/gorilla/websocket` to `v1.5.4-0.20240701034025-d67f41855da4` (`govulncheck` 0 vulnerabilities).
- Use `os.Root` + `Lchown` on Unix data directory hardening (`gosec` G122 clean).
- Close underlying `ssh.Client` in `SFTPSession.Close()`, enforce `op_mode` on all SFTP uploads, enforce Bearer-first auth precedence, hide `totp_url` once TOTP is enabled, revoke other sessions on password change, and enforce optional `ip_whitelist` globally across `/api/*`.

### Beta Readiness & Features
- Full end-to-end `base_path` support: backend injects `<base>` and `<meta name="vpshub-base">` into embedded SPA `index.html`; frontend routes, API fetches, SSE streams, exports, and WebSSH WebSockets automatically respect `base_path`.
- Expanded service fingerprint catalog from 15 to 25 services (`podman`, `openresty`, `pm2`, `mariadb`, `node-exporter`, `uptime-kuma`, `tuic`, `3x-ui`, `frp`, `tailscale`).
- Extended read-only scan script with `cpu_cores`, `swap_total_kb`/`swap_free_kb`, `virt`, `timezone`, and `firewall` detection; fixed checkup `disk_high` percentage parsing.
- Modularized frontend (`App.tsx` and `ops.tsx` split into lazy-loaded `pages/`, `ops/`, `components/`, `lib/`), isolating `@xterm/xterm` into a lazy `WebSSH` chunk and reducing initial JS bundle by 61% (`814 kB` → `316 kB`) with 0 `oxlint` warnings.
- Added release build scripts (`scripts/build-release.sh`, `scripts/build-release.ps1`) and CI `npm run lint` gate.
