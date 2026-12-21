#!/usr/bin/env bash
set -euo pipefail

MODE="${1:---fast}"

run_stage() {
  local stage="$1"
  shift
  if ! "$@"; then
    echo "VERIFY_FAILED:${stage}" >&2
    exit 1
  fi
}

case "${MODE}" in
  --fast|"")
    run_stage "verify_fast" python3 scripts/verify.py --fast
    ;;
  --full)
    run_stage "verify_fast" python3 scripts/verify.py --fast
    run_stage "build" pnpm build
    run_stage "smoke_electron" pnpm smoke:electron
    ;;
  *)
    echo "Usage: $0 [--fast|--full]" >&2
    echo "VERIFY_FAILED:args" >&2
    exit 1
    ;;
esac

echo "VERIFY_PASSED"
