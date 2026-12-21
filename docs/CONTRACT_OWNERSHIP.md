# LitheDesk — Contract & Ownership Map

This document defines the frozen Phase 0 contract paths, the 8-domain ownership matrix, import boundaries, and the parallel agent workflow rules for LitheDesk (`electron-typescript`).

## 1. Phase 0 Frozen Contract Paths

These paths are frozen during Phase 0 and must not be modified by Phase 1 feature workers without explicit coordinator/human approval:

- `src/shared/contracts/**`
- `src/shared/ipc.ts`
- `src/preload/index.ts`
- `src/main/ipc-handlers.ts`
- `src/renderer/src/App.tsx`
- `src/renderer/src/main.tsx`
- `src/renderer/src/styles/tokens.css`
- `.harness.json`
- `scripts/arch_guard.py`
- `scripts/verify.py`
- `scripts/verify.sh`

## 2. 8-Domain Ownership Matrix

| Domain | `shared` | `preload` | `main` | `renderer` |
| --- | --- | --- | --- | --- |
| `workspace` | `src/shared/contracts/workspace.ts` | `window.api.workspace.*` | `src/main/workspace-*.ts` | `src/renderer/src/features/workspace/**` |
| `document` | `src/shared/contracts/document.ts` | `window.api.document.*` | `src/main/document-*.ts` | `src/renderer/src/features/document/**` |
| `editor` | `src/shared/contracts/editor.ts` | `window.api.editor.*` | `src/main/font-service.ts` | `src/renderer/src/features/editor/**` |
| `ai` | `src/shared/contracts/ai.ts` | `window.api.ai.*` | `src/main/ai-*.ts` | `src/renderer/src/features/ai/**` |
| `references` | `src/shared/contracts/references.ts` | `window.api.references.*` | `src/main/references-*.ts` | `src/renderer/src/features/references/**` |
| `export` | `src/shared/contracts/export.ts` | `window.api.export.*` | `src/main/export-*.ts` | `src/renderer/src/features/export/**` |
| `update` | `src/shared/contracts/update.ts` | `window.api.update.*` | `src/main/update-*.ts` | `src/renderer/src/features/update/**` |
| `shell` | `src/shared/contracts/shell.ts` | `window.api.shell.*` | `src/main/shell-*.ts` | `src/renderer/src/features/shell/**` |

## 3. Dependency & Import Boundaries

1. **Zero cross-feature import rule**:
   - `src/renderer/src/features/A/**` MUST NOT import from `src/renderer/src/features/B/**`.
   - Cross-domain UI composition is wired exclusively through React `slot` props in `src/renderer/src/App.tsx`.
2. **Read-only shared service rule**:
   - `src/main/font-service.ts` is owned by `editor`.
   - `export` may import and consume `src/main/font-service.ts` in a read-only capacity (do not modify its public API or behavior from `export` tasks).

## 4. Parallel Workflow (`/swarm` + `jj-parallel-helper`)

- Spawn isolated Jujutsu workspaces under `$TMPDIR` (via `jj-parallel-helper spawn <base> <task>`). Never hardcode `/tmp/`.
- Always pass `workspace: "inherit"` when calling `swarm(action="add")` for `jj` repos; point each worker to its own spawned `jj workspace` path in the brief.
- Symlink `node_modules` into each spawned workspace if not already present (ignored by `.gitignore`).
- Phase 1 workers must run local verification (`./scripts/verify.sh`), commit their work with `jj describe -m "..."` and a local bookmark, and **must never run `jj git push` or `git push`**.
