# 发版前核对清单（RELEASE_CHECKLIST）

每次发布新版本前，请逐项核对以下 10 项清单，全部勾选后再打 Tag 发版。

- [ ] 1. **开源许可审计通过**：执行 `pnpm check:licenses` 零报错，确认无 `GPL`/`AGPL`/`LGPL`/`MPL`/`SSPL` 及 `@tiptap-pro/*` 依赖。
- [ ] 2. **第三方声明已更新**：执行 `pnpm generate:notices`，确认 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) 与当前依赖树一致。
- [ ] 3. **零商用字体核查**：确认源码、静态资源与构建产物中不包含任何商用字体文件（仅保留开源兜底字体）。
- [ ] 4. **类型检查与单元测试全绿**：执行 `pnpm typecheck` 与 `pnpm test`，全部通过且无新增 `.skip`。
- [ ] 5. **Electron 冒烟验证通过**：执行 `pnpm smoke:electron`，确认主进程安全基线、`lithe-asset://` 与纯离线安全锁正常。
- [ ] 6. **性能基准已复核**：执行 `pnpm bench`，更新并核对 [PERFORMANCE_BENCHMARK.md](./PERFORMANCE_BENCHMARK.md) 中的实测基线与预算差异。
- [ ] 7. **Linux 本地/CI 打包与实测**：执行 `pnpm dist:linux`（或在 Fedora 本机无 `libxcrypt-compat` 时执行 `pnpm dist:linux:appimage`），确认 GitHub Actions 产出 `.AppImage`、`.deb` 与 Fedora `.rpm`，并在本地实测打开工作区、编辑保存、AI 探测与导出流程。
- [ ] 8. **Windows CI 产物验证**：确认 GitHub Actions / Windows CI 已成功产出 NSIS 安装包（`pnpm dist:win`）并通过基础安装启动检查。
- [ ] 9. **文档与版本号同步**：确认 `package.json`、[README.md](../README.md)、[SPEC.md](../SPEC.md)、[ROADMAP.md](../ROADMAP.md) 中的版本号与变更说明一致。
- [ ] 10. **受控 Tag 发版与归档**：通过 PR 合并至受保护 `main` 后再打正式版本 Tag（如 `v0.1.0`），并将最终验收报告留存于 `outputs/`（不提交进 Git）。
