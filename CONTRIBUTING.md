# 贡献指南（CONTRIBUTING）

感谢关注并参与 **LitheDesk** 开发！请在提交改动前阅读以下环境要求、工作流与门禁规范。

## 1. 本地环境要求

- **Node.js**：`>= 22.x`
- **包管理器**：`pnpm`（与仓库 lockfile 保持一致）
- **操作系统**：Linux（日常开发与打包验证）/ Windows（CI 构建 NSIS 安装包）/ macOS
- **版本控制**：本机研发平台默认使用 `jj`（colocated 模式，保留 `.git/`）
- **可选本地 AI**：[Ollama](https://ollama.com/)（`http://127.0.0.1:11434`），用于端到端联调 AI 写作功能

## 2. 分支、提交与 PR 流程（`jj` + 本地 Forgejo）

1. 使用 `jj` 同步并创建任务变更：
   ```bash
   jj status
   jj new
   ```
2. 完成修改并通过本地检查后，整理提交描述并推送 `ai/<task-slug>` 书签至本地 Forgejo：
   ```bash
   jj describe -m "feat: <简明说明>"
   jj bookmark set ai/<task-slug>
   jj git push --remote forgejo -b ai/<task-slug>
   ```
3. 使用 `devflow-pr` 向受保护的 `main` 分支发起 Pull Request，等待人工验收合并。
4. **禁止事项**：
   - 禁止直接推送 `main` / `master`。
   - 禁止未经明确授权直接推送 GitHub `origin`。
   - 禁止自行合并 PR（合并即验收签字）。

## 3. 严格宽松开源协议门禁

所有运行时与开发期依赖必须位于 [SPEC.md](./SPEC.md) 第 3 节定义的宽松许可证白名单内：

- **允许**：`MIT`、`Apache-2.0`、`BSD-2-Clause`、`BSD-3-Clause`、`ISC`、`0BSD`、`CC0-1.0`、`Unlicense`、`BlueOak-1.0.0`、`Python-2.0`、`Zlib`、`MIT-0`、`SIL-OFL-1.1`、`WTFPL`、`CC-BY-4.0`。
- **严禁**：`GPL`、`AGPL`、`LGPL`、`MPL`、`SSPL` 等传染性协议，以及 `@tiptap-pro/*` 或任何商用字体文件。

每次新增或升级依赖后，**必须**执行：

```bash
pnpm check:licenses
pnpm generate:notices
```

确认 `THIRD_PARTY_NOTICES.md` 已同步更新且门禁零报错。

## 4. 测试与验证命令

提交 PR 前，请至少在本地通过以下检查：

```bash
pnpm typecheck
pnpm test
pnpm check:licenses
pnpm build
```

涉及 Electron 主进程、安全锁、自定义协议或打包改动时，还应执行：

```bash
pnpm smoke:electron
```

## 5. 临时文件与 `$TMPDIR` 规范

- **严禁**在代码、脚本或测试中写死 `/tmp/...` 路径。
- 临时目录一律通过 `os.tmpdir()`、`mktemp -d`、`tempfile` 或测试框架提供的临时目录（受 `$TMPDIR` 控制）创建，并在结束后清理。
- 最终验收证据（截图、基准报告等）仅保留最终版在 `outputs/`（不提交进 Git）。
- 新增回归测试请放入 `tests/`（或仓库既有测试目录），不得为了通过测试而削弱断言或添加 `.skip`。
