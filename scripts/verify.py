#!/usr/bin/env python3
"""Worktree-safe, $TMPDIR-isolated repository verification runner (stdlib-only)."""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def make_env() -> dict[str, str]:
    env = os.environ.copy()
    for var in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
        env.pop(var, None)
    tmp_base = env.get("TMPDIR") or tempfile.gettempdir()
    Path(tmp_base).mkdir(parents=True, exist_ok=True)
    env["TMPDIR"] = tmp_base
    return env


def run_steps(steps: list[tuple[str, list[str]]], env: dict[str, str]) -> int:
    results: list[tuple[str, int, float]] = []
    t_total = time.monotonic()
    for name, cmd in steps:
        print(f"\n=== [{name}] {' '.join(cmd)} ===", flush=True)
        t0 = time.monotonic()
        proc = subprocess.run(cmd, cwd=str(ROOT), env=env, check=False)
        dur = round(time.monotonic() - t0, 2)
        results.append((name, proc.returncode, dur))
        if proc.returncode != 0:
            break

    print("\n--- Verification Summary ---")
    for name, rc, dur in results:
        print(f"  {name:<16} {'PASS' if rc == 0 else 'FAIL'}  ({dur}s)")
    print(f"  total            {round(time.monotonic() - t_total, 2)}s")
    return 0 if all(rc == 0 for _, rc, _ in results) else 1


def _resolve_main_root() -> Path:
    res = subprocess.run(
        ["git", "-C", str(ROOT), "rev-parse", "--git-common-dir"],
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode == 0 and res.stdout.strip():
        common = Path(res.stdout.strip())
        if not common.is_absolute():
            common = (ROOT / common).resolve()
        if common.name == ".git":
            return common.parent
    return ROOT


def _resolve_node_runner() -> list[str] | None:
    main_root = _resolve_main_root()
    has_node_modules = (ROOT / "node_modules").exists() or (main_root / "node_modules").exists()
    if not has_node_modules:
        return None
    if shutil.which("npm"):
        return ["npm", "run"]
    if shutil.which("pnpm"):
        return ["pnpm", "run"]
    return None


def _resolve_pytest_cmd() -> list[str] | None:
    main_root = _resolve_main_root()
    for base in (main_root, ROOT):
        py = base / ".venv" / "bin" / "python"
        if py.is_file():
            chk = subprocess.run([str(py), "-c", "import pytest"], capture_output=True, check=False)
            if chk.returncode == 0:
                return [str(py), "-m", "pytest", "-q", "tests/"]
    if shutil.which("uv"):
        return ["uv", "run", "--offline", "--with", "pytest", "python", "-m", "pytest", "-q", "tests/"]
    chk = subprocess.run([sys.executable, "-c", "import pytest"], capture_output=True, check=False)
    if chk.returncode == 0:
        return [sys.executable, "-m", "pytest", "-q", "tests/"]
    return None


def _node_steps_or_skip(script_names: list[str], env: dict[str, str]) -> list[tuple[str, list[str]]] | None:
    runner = _resolve_node_runner()
    if runner is not None:
        return [(name, [*runner, name]) for name in script_names]
    if env.get("CI") == "true":
        print(
            f"SKIP: Node toolchain or node_modules unavailable in CI=true; skipping {', '.join(script_names)}",
            flush=True,
        )
        return []
    print(
        f"ERROR: Node toolchain (npm/pnpm) or node_modules missing for: {', '.join(script_names)}",
        file=sys.stderr,
    )
    return None


def run_fast(env: dict[str, str]) -> int:
    steps: list[tuple[str, list[str]]] = [("arch_guard", [sys.executable, "scripts/arch_guard.py"])]
    if shutil.which("ruff"):
        py_files = [
            p for p in ROOT.rglob("*.py")
            if not (set(p.relative_to(ROOT).parts) & {".git", ".jj", ".venv", "__pycache__", "outputs"})
        ]
        if py_files:
            steps.append(("ruff", ["ruff", "check", "."]))
    if (ROOT / "tests").is_dir() and any((ROOT / "tests").rglob("test_*.py")):
        pt = _resolve_pytest_cmd()
        if pt:
            steps.append(("pytest", pt))
        else:
            print("ERROR: tests/ exists but no working pytest environment found (avoid broken global shim)", file=sys.stderr)
            return 1

    node_steps = _node_steps_or_skip(["typecheck", "test", "check:licenses"], env)
    if node_steps is None:
        return 1
    steps.extend(node_steps)
    return run_steps(steps, env)


def run_ui(env: dict[str, str]) -> int:
    node_steps = _node_steps_or_skip(["build", "smoke:electron"], env)
    if node_steps is None:
        return 1
    if not node_steps:
        return 0
    return run_steps(node_steps, env)


def main() -> int:
    ap = argparse.ArgumentParser(description="Repository verification runner")
    ap.add_argument("--fast", action="store_true", help="Run fast checks")
    ap.add_argument("--ui", action="store_true", help="Run UI/E2E checks")
    ap.add_argument("--all", action="store_true", help="Run fast and UI checks")
    args = ap.parse_args()
    if not any((args.fast, args.ui, args.all)):
        args.fast = True

    env = make_env()
    if (args.fast or args.all) and run_fast(env) != 0:
        return 1
    if (args.ui or args.all) and run_ui(env) != 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
