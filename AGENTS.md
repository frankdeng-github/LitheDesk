# LitheDesk — Project Map & Engineering Rules

## 1. Stack & Layout
- **Stack**: `electron-typescript`
- **Contracts & Ownership**: See `docs/CONTRACT_OWNERSHIP.md`
- **Module Map**: See `docs/FEATURE_MAP.md`
- **Decisions & Pitfalls**: See `memory/MEMORY.md` (never write secrets/tokens)

## 2. Hard Rules
- **Temp files**: Never hardcode `/tmp/...`; use `$TMPDIR` or `tempfile`. Final verification artifacts go in `outputs/` (gitignored).
- **Protected files**: Never weaken tests, add `.skip`/`@pytest.mark.skip`, or bypass `scripts/verify.py` / `scripts/arch_guard.py`.
- **Test-first**: Never write directly to production nodes without explicit release authorization.

## 3. Verification & Definition of Done
1. Unified verify wrapper: `./scripts/verify.sh` (fast) or `./scripts/verify.sh --full`
2. Fast local check: `python3 scripts/verify.py --fast`
3. Build check: `pnpm build`
4. Electron smoke test: `pnpm smoke:electron`
5. Fail-closed isolated verification (required before stop/merge): `harness-verify --repo . --mode fast`
6. Heterogeneous cross-review: `cross-review --repo . --author-family gemini --evidence-json <evidence_path>`
