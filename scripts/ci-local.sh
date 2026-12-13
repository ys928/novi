#!/usr/bin/env bash
# Mirrors the main "test" job in .github/workflows/ci.yml (not Android build).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ -n "${NOVI_SKIP_CI:-}" ]]; then
	echo "NOVI_SKIP_CI is set; skipping local CI checks."
	exit 0
fi

require_cmd() {
	if ! command -v "$1" >/dev/null 2>&1; then
		echo "error: '$1' is not on PATH (required for local CI)." >&2
		exit 1
	fi
}

require_cmd bun
require_cmd cargo

echo "==> eslint"
bun run lint

echo "==> prettier"
bun run format:check

echo "==> rustfmt"
(cd src-tauri && cargo fmt --check)

echo "==> clippy"
(cd src-tauri && cargo clippy --all-targets -- -D warnings)

echo "==> cargo test"
(cd src-tauri && cargo test)

echo "==> vitest"
bun run test

echo "==> frontend build"
bun run build

echo "Local CI checks passed."