# LitheDesk

面向中文正式材料、报告、公文与日常长文写作的**离线优先、轻量级 AI 写作与成稿工作台**。

> 当前版本：`v0.1.0`（阶段一：纯净写作底座） · 许可协议：[MIT](./package.json)

## 核心特性

- **纯净 `.md` 单一事实源**：基于 GFM 无损子集，图片保存于同级 `assets/<doc-slug>/`；支持打开工作文件夹与单文件；绝不自动注入 YAML frontmatter，元数据独立存储于 `.lithedesk/workspace.json` 与 `userData/app-state.json`。
- **原子写入防损坏**：自动保存与手动保存均采用临时文件原子替换策略，降低崩溃或断电导致的损坏风险。
- **主进程纯离线安全锁**：默认开启、零遥测，仅放行 loopback 与可选 RFC1918 局域网段及内部协议，硬拦截公网域名与外网 IP。
- **Electron 安全基线**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、严格 CSP、导航与弹窗拦截，以及防 `../` 路径穿越的 `lithe-asset://` 协议。
- **严格宽松开源协议**：仅使用 MIT / Apache-2.0 / BSD 等宽松许可依赖，内置 `pnpm check:licenses` 门禁，禁止传染性协议与 `@tiptap-pro/*`。

## 阶段一当前能力范围

本阶段聚焦于**纯净写作底座与安全外壳**：
- Electron + `electron-vite 6` + Vite 7 + React 19 + TypeScript + TipTap v3 开源核心。
- 纯净 `.md` 所见即所得编辑、工作区/单文件管理与安全本地图片渲染。
- 主进程纯离线安全锁与原子持久化基础设施。
- 规范文档（[SPEC.md](./SPEC.md)）、路线图（[ROADMAP.md](./ROADMAP.md)）与许可审计门禁。

> AI 协同写作（Ollama / OpenAI 兼容端点、划词悬浮流式 Diff、全文对话栏）规划在阶段二；本地参考资料（`.docx`/`.pdf`/`.txt` + BM25 检索）与双模板规范导出规划在阶段三。详细边界与非目标见 [SPEC.md](./SPEC.md)。

## 本地开发、测试与构建命令

```bash
# 安装依赖
pnpm install

# 启动开发环境
pnpm dev

# 类型检查（Node 主进程 + Web 渲染进程）
pnpm typecheck

# 运行单元测试
pnpm test

# 执行开源依赖许可证合规检查
pnpm check:licenses

# 构建应用
pnpm build

# 预览构建产物
pnpm preview

# Electron 冒烟验证
pnpm smoke:electron
```

## 文档导航

- [SPEC.md](./SPEC.md)：完整权威技术规范（定位、安全模型、持久化、离线锁、阶段二/三协议、性能预算）
- [ROADMAP.md](./ROADMAP.md)：阶段一至阶段四里程碑与验收标准

## 许可证

本项目采用 **MIT** 许可协议。所有依赖均须通过 `pnpm check:licenses` 白名单审计。
