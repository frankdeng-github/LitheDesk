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
SKIP_PARTS = {".git", ".jj", ".venv", "node_modules", "outputs", "dist", "out", "target", "__pycache__", ".pytest_cache"}

RE_BARE_EXCEPT = re.compile(r"^\s*except\s*:", re.MULTILINE)
RE_EXCEPT_PASS = re.compile(r"except\b[^:\n]*:\s*\n\s*pass\b", re.MULTILINE)
RE_HARDCODED_TMP = re.compile(r"""['"]/tmp/""")
RE_TS_IMPORT = re.compile(
    r"""(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)""",
    re.MULTILINE,
)
RE_TS_ANY = re.compile(r"(?::\s*any\b|\bas\s+any\b)")

SCAN_DIRS = ("src", "app", "api", "pkg", "harness", "lib")
CODE_EXTS = {".py", ".ts", ".tsx"}
CSS_EXTS = {".css"}

HUB_LINE_LIMITS: dict[str, int] = {
    "src/renderer/src/App.tsx": 260,
    "src/main/ipc-handlers.ts": 70,
    "src/shared/ipc.ts": 80,
    "src/preload/index.ts": 60,
}

FORBIDDEN_FILES: tuple[str, ...] = (
    "src/renderer/src/styles/editor.css",
)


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


def extract_ts_imports(text: str) -> list[str]:
    imports: list[str] = []
    for match in RE_TS_IMPORT.finditer(text):
        spec = match.group(1) or match.group(2)
        if spec:
            imports.append(spec)
    return imports


def _resolve_relative_rel(file_path: Path, spec: str) -> str | None:
    if not spec.startswith("."):
        return None
    target = (file_path.parent / spec).resolve()
    try:
        return target.relative_to(ROOT).as_posix()
    except ValueError:
        return None


def _is_forbidden_spec(spec: str, prefixes: tuple[str, ...]) -> bool:
    for prefix in prefixes:
        if prefix.endswith(("/", ":")):
            if spec.startswith(prefix):
                return True
        else:
            if spec == prefix or spec.startswith(prefix + "/"):
                return True
    return False


def check_ts_boundaries(path: Path, rel: str, text: str) -> list[str]:
    errors: list[str] = []
    imports = extract_ts_imports(text)

    if rel.startswith("src/renderer/src/features/"):
        parts = rel.split("/")
        current_feature = parts[4] if len(parts) > 4 else None
        if current_feature:
            for spec in imports:
                if spec.startswith("@renderer/features/"):
                    target_feature = spec.split("/")[2] if len(spec.split("/")) > 2 else ""
                    if target_feature and target_feature != current_feature:
                        errors.append(
                            f"{rel}: cross-feature import '{spec}' ({current_feature} -> {target_feature})"
                        )
                elif spec.startswith("."):
                    resolved = _resolve_relative_rel(path, spec)
                    if resolved and resolved.startswith("src/renderer/src/features/"):
                        rparts = resolved.split("/")
                        target_feature = rparts[4] if len(rparts) > 4 else ""
                        if target_feature and target_feature != current_feature:
                            errors.append(
                                f"{rel}: cross-feature import '{spec}' ({current_feature} -> {target_feature})"
                            )

    if rel.startswith("src/renderer/"):
        for spec in imports:
            if _is_forbidden_spec(spec, ("@main/", "src/main/", "electron", "node:")):
                errors.append(f"{rel}: forbidden renderer import '{spec}'")
            elif spec.startswith("."):
                resolved = _resolve_relative_rel(path, spec)
                if resolved and resolved.startswith("src/main/"):
                    errors.append(f"{rel}: forbidden renderer import '{spec}' (resolves to {resolved})")

    elif rel.startswith("src/shared/"):
        for spec in imports:
            if _is_forbidden_spec(spec, ("@main/", "@renderer/", "electron", "react", "node:")):
                errors.append(f"{rel}: forbidden shared import '{spec}'")

    elif rel.startswith("src/preload/"):
        for spec in imports:
            if _is_forbidden_spec(spec, ("@main/", "@renderer/", "react")):
                errors.append(f"{rel}: forbidden preload import '{spec}'")

    return errors


def check_hard_rules(path: Path, rel: str, text: str) -> list[str]:
    errors: list[str] = []
    if path.suffix == ".py":
        if RE_BARE_EXCEPT.search(text):
            errors.append(f"{rel}: forbidden bare 'except:'")
        if RE_HARDCODED_TMP.search(text):
            errors.append(f"{rel}: forbidden hardcoded '/tmp/' path (use $TMPDIR / tempfile)")
    elif path.suffix in {".ts", ".tsx"} and rel.startswith("src/"):
        if RE_HARDCODED_TMP.search(text):
            errors.append(f"{rel}: forbidden hardcoded '/tmp/' path (use $TMPDIR / os.tmpdir())")
        errors.extend(check_ts_boundaries(path, rel, text))
    return errors


def check_hub_and_forbidden(explicit: list[str] | None) -> list[str]:
    errors: list[str] = []
    if explicit:
        targets = {
            (Path(raw).resolve() if Path(raw).is_absolute() else (ROOT / raw).resolve()).relative_to(ROOT).as_posix()
            for raw in explicit
            if (Path(raw).resolve() if Path(raw).is_absolute() else (ROOT / raw).resolve()).is_relative_to(ROOT)
        }
    else:
        targets = None

    for rel in FORBIDDEN_FILES:
        if (targets is None or rel in targets) and (ROOT / rel).exists():
            errors.append(f"{rel}: forbidden file must not exist")

    for rel, max_lines in HUB_LINE_LIMITS.items():
        if targets is None or rel in targets:
            p = ROOT / rel
            if p.is_file():
                line_count = len(p.read_text(encoding="utf-8", errors="replace").splitlines())
                if line_count > max_lines:
                    errors.append(f"{rel}: hub line limit exceeded ({line_count} > {max_lines})")

    return errors


def count_ratchet(path: Path, rel: str, text: str) -> dict[str, int]:
    if rel.startswith("tests/") or "/tests/" in rel:
        return {}
    if path.suffix == ".py":
        return {"py_except_pass": len(RE_EXCEPT_PASS.findall(text))}
    if path.suffix in {".ts", ".tsx"} and rel.startswith("src/"):
        return {"ts_any": len(RE_TS_ANY.findall(text))}
    return {}


def main() -> int:
    ap = argparse.ArgumentParser(description="Repository architecture guard")
    ap.add_argument("--file", action="append", help="Check specific file(s)")
    ap.add_argument("--write-baseline", action="store_true", help="Write .arch-baseline.json")
    args = ap.parse_args()

    files = iter_files(args.file)
    hard_errors: list[str] = check_hub_and_forbidden(args.file)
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
