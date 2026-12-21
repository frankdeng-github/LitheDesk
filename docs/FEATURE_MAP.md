# LitheDesk — Feature & Module Map

- **Stack**: `electron-typescript`
- **Contracts & Ownership**: `docs/CONTRACT_OWNERSHIP.md`
- **Harness**: `.harness.json`, `scripts/verify.py`, `scripts/verify.sh`, `scripts/arch_guard.py`, `.arch-baseline.json`

## Modules
- `workspace`: Project/workspace lifecycle, recent workspaces, and file tree (`features/workspace`, `main/workspace-*`)
- `document`: Document CRUD, persistence, metadata, and snapshots (`features/document`, `main/document-*`)
- `editor`: Core editing canvas, formatting, and font registry (`features/editor`, `main/font-service.ts`)
- `ai`: AI assistant prompts, streaming completions, and inline actions (`features/ai`, `main/ai-*`)
- `references`: Citations, bibliography, and source link management (`features/references`, `main/references-*`)
- `export`: Document export pipelines consuming `font-service.ts` read-only (`features/export`, `main/export-*`)
- `update`: App version checks, release channels, and auto-update state (`features/update`, `main/update-*`)
- `shell`: Window chrome, menus, shortcuts, and layout shell (`features/shell`, `main/shell-*`)
