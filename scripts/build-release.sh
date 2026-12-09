#!/usr/bin/env bash
# Build VPSHub release binary with embedded frontend assets.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="${1:-0.2.0-beta.1}"
OUT="${2:-$ROOT/bin/vpshub}"

echo "== Building frontend (web/) =="
(cd "$ROOT/web" && npm run lint && npm run build)

echo "== Building Go binary (version=${VERSION}) =="
mkdir -p "$(dirname "$OUT")"
(cd "$ROOT" && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o "$OUT" ./cmd/vpshub)

echo "Built: $OUT (version=${VERSION})"
