#!/usr/bin/env python3
"""Architecture & hygiene guardrails (stdlib-only, supports --file and ratchet baseline)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASELINE_PATH = ROOT / ".arch-baseline.json"
SKIP_PARTS = {".git", ".jj", ".venv", "node_modules", "outputs", "dist", "target", "__pycache__", ".pytest_cache"}

RE_BARE_EXCEPT = re.compile(r"^\s*except\s*:", re.MULTILINE)
RE_EXCEPT_PASS = re.compile(r"except\b[^:\n]*:\s*\n\s*pass\b", re.MULTILINE)
RE_HARDCODED_TMP = re.compile(r"""['"]/tmp/""")
SCAN_DIRS = ("src", "app", "api", "pkg", "harness", "lib")
CODE_EXTS = {".py"}
CSS_EXTS: set[str] = set()


def iter_files(explicit: list[str] | None) -> list[Path]:
    if explicit:
        out: list[Path] = []
        for raw in explicit:
            p = Path(raw).resolve() if Path(raw).is_absolute() else (ROOT / raw).resolve()
            if p.is_file():
                out.append(p)
        return sorted(set(out))

    found: list[Path] = []
    roots = [ROOT / d for d in SCAN_DIRS if (ROOT / d).is_dir()]
    if not roots:
        roots = [ROOT]
    for base in roots:
        for p in base.rglob("*"):
            if not p.is_file():
                continue
            rel_parts = set(p.relative_to(ROOT).parts)
            if rel_parts & SKIP_PARTS or "scripts" in p.relative_to(ROOT).parts[:1]:
                continue
            if p.suffix in CODE_EXTS or p.suffix in CSS_EXTS:
                found.append(p)
    return sorted(set(found))


def check_hard_rules(path: Path, rel: str, text: str) -> list[str]:
    errors: list[str] = []
    if path.suffix == ".py":
        if RE_BARE_EXCEPT.search(text):
            errors.append(f"{rel}: forbidden bare 'except:'")
        if RE_HARDCODED_TMP.search(text):
            errors.append(f"{rel}: forbidden hardcoded '/tmp/' path (use $TMPDIR / tempfile)")
    return errors


def count_ratchet(path: Path, rel: str, text: str) -> dict[str, int]:
    if path.suffix != ".py" or rel.startswith("tests/") or "/tests/" in rel:
        return {}
    return {
        "py_except_pass": len(RE_EXCEPT_PASS.findall(text)),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Repository architecture guard")
    ap.add_argument("--file", action="append", help="Check specific file(s)")
    ap.add_argument("--write-baseline", action="store_true", help="Write .arch-baseline.json")
    args = ap.parse_args()

    files = iter_files(args.file)
    hard_errors: list[str] = []
    ratchet_counts: dict[str, dict[str, int]] = {}

    for p in files:
        try:
            rel = p.relative_to(ROOT).as_posix()
        except ValueError:
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        hard_errors.extend(check_hard_rules(p, rel, text))
        counts = count_ratchet(p, rel, text)
        if any(v > 0 for v in counts.values()):
            ratchet_counts[rel] = counts

    if args.write_baseline:
        BASELINE_PATH.write_text(json.dumps({"files": ratchet_counts}, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"Wrote baseline to {BASELINE_PATH.name} ({len(ratchet_counts)} files)")
        return 1 if hard_errors else 0

    baseline: dict[str, dict[str, int]] = {}
    if BASELINE_PATH.is_file():
        baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8")).get("files", {})

    ratchet_errors: list[str] = []
    for rel, counts in ratchet_counts.items():
        prev = baseline.get(rel, {})
        for metric, val in counts.items():
            allowed = prev.get(metric, 0)
            if val > allowed:
                ratchet_errors.append(f"{rel}: {metric} increased ({val} > baseline {allowed})")

    all_errors = hard_errors + ratchet_errors
    if all_errors:
        for err in all_errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    print(f"arch_guard: OK ({len(files)} files checked)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
