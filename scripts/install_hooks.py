#!/usr/bin/env python3
"""Install worktree-safe .git/hooks/pre-commit running scripts/verify.py --fast."""
from __future__ import annotations

import shutil
import stat
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARKER = "# agent-harness-managed-pre-commit"

HOOK_BODY = f"""#!/usr/bin/env bash
{MARKER}
set -euo pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
REPO_ROOT="$(git rev-parse --show-toplevel)"
exec python3 "$REPO_ROOT/scripts/verify.py" --fast
"""


def main() -> int:
    res = subprocess.run(
        ["git", "-C", str(ROOT), "rev-parse", "--git-common-dir"],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0 or not res.stdout.strip():
        print("Not a git repository; skipping hook install.", file=sys.stderr)
        return 1
    common = Path(res.stdout.strip())
    if not common.is_absolute():
        common = (ROOT / common).resolve()
    hooks_dir = common / "hooks"
    hooks_dir.mkdir(parents=True, exist_ok=True)
    hook_path = hooks_dir / "pre-commit"

    if hook_path.is_symlink():
        hook_path.unlink()
    elif hook_path.is_file():
        existing = hook_path.read_text(encoding="utf-8", errors="ignore")
        if MARKER not in existing:
            backup = hooks_dir / "pre-commit.pre-harness.bak"
            shutil.copy2(hook_path, backup)
            print(f"Backed up existing pre-commit hook to {backup}")

    hook_path.write_text(HOOK_BODY, encoding="utf-8")
    hook_path.chmod(hook_path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    print(f"Installed pre-commit hook at {hook_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
