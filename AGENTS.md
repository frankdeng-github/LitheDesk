# LitheDesk — Project Map & Engineering Rules

## 1. Stack & Layout
- **Stack**: `python`
- **Module Map**: See `docs/FEATURE_MAP.md`
- **Decisions & Pitfalls**: See `memory/MEMORY.md` (never write secrets/tokens)

## 2. Hard Rules
- **Temp files**: Never hardcode `/tmp/...`; use `$TMPDIR` or `tempfile`. Final verification artifacts go in `outputs/` (gitignored).
- **Protected files**: Never weaken tests, add `.skip`/`@pytest.mark.skip`, or bypass `scripts/verify.py` / `scripts/arch_guard.py`.
- **Test-first**: Never write directly to production nodes without explicit release authorization.

## 3. Verification & Definition of Done
1. Fast local check: `python3 scripts/verify.py --fast`
2. Fail-closed isolated verification (required before stop/merge): `harness-verify --repo . --mode fast`
3. Heterogeneous cross-review: `cross-review --repo . --author-family gemini --evidence-json <evidence_path>`
