# LitheDesk

面向中文正式材料、报告、公文与日常长文写作的**离线优先、轻量级 AI 写作与成稿工作台**。

> 当前版本：`v0.1.0`（阶段一至阶段四主体能力已就绪，待性能基线回填与发版验收） · 许可协议：[MIT](./package.json) · 第三方声明：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)

## 核心特性

- **主进程纯离线安全锁**：默认开启、零遥测、零后台联网探测；仅放行 loopback 与可选 RFC1918 局域网段及内部协议（`lithe-asset://`），硬拦截公网域名与外网 IP。
- **纯净 `.md` 单一事实源**：基于 GFM 无损子集，图片保存于同级 `assets/<doc-slug>/`；支持打开工作文件夹与单文件；绝不自动注入 YAML frontmatter，元数据独立存储于 `.lithedesk/workspace.json` 与 `userData/app-state.json`。原子写入防损坏。
- **Ollama / OpenAI 兼容 AI**：自动探测本地 Ollama（`http://127.0.0.1:11434`），支持配置任意本地/内网 OpenAI 兼容端点，所有请求统一受主进程纯离线安全锁管控。
- **划词流式 Diff 改写**：选中段落触发润色/改写/扩写/精简，悬浮展示流式 Diff 对比；支持随时中断且不破坏原文；采纳修改通过单次事务写入，一次 `Ctrl+Z` 完整撤销。
- **BM25 参考资料检索**：支持 `.docx`、`.pdf`、`.txt`、`.md` 本地纯离线文本提取，短文直喂、超长文档本地 BM25 分块检索与引用溯源，配备 Token 预算条与扫描版 PDF 低密度告警。
- **公文 GB/T 9704 与现代报告导出**：内置“公文简洁版（GB/T 9704）”与“现代报告版”双模板导出；安装包仅内置开源字体兜底，支持一键映射本机国标字体（`仿宋_GB2312`、`黑体`、`楷体_GB2312`、`方正小标宋`），绝不随包分发商用字体。
- **严格宽松开源协议**：仅使用 MIT / Apache-2.0 / BSD 等宽松许可依赖，内置 `pnpm check:licenses` 门禁与 `THIRD_PARTY_NOTICES.md`，禁止传染性协议与 `@tiptap-pro/*`。

## 本地 Ollama 3 步快速上手

1. **安装并启动 Ollama**：前往 Ollama 官网下载安装，确认本地服务运行在 `http://127.0.0.1:11434`。
2. **拉取中文写作模型**：在终端执行例如：
   ```bash
   ollama pull qwen2.5:7b
   ```
3. **打开 LitheDesk 开始写作**：启动应用（`pnpm dev` 或安装包）→ 打开工作文件夹或 `.md` 文件 → 应用自动探测本地 Ollama；在编辑器中选中段落即可唤起流式 Diff 改写，或打开右侧全文对话栏协同写作。

## 常用快捷键速查表

| 快捷键 | 功能说明 |
| --- | --- |
| `Ctrl+S` / `Cmd+S` | 手动保存当前文档（原子写入） |
| `Ctrl+Z` / `Cmd+Z` | 撤销（AI 采纳后的修改支持单步完整撤销） |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 |
| `Ctrl+B` / `Cmd+B` | 加粗 |
| `Ctrl+I` / `Cmd+I` | 斜体 |
| `Esc` | 中断当前流式 AI 生成 / 关闭悬浮卡片 |

## 开发、测试、基准与打包命令

```bash
# 安装依赖
pnpm install

# 启动开发环境
pnpm dev

# 类型检查（Node 主进程 + Web 渲染进程）
pnpm typecheck

# 运行单元测试
pnpm test

# 开源依赖许可证合规检查
pnpm check:licenses

# 生成/更新第三方许可声明
pnpm generate:notices

# 运行端到端性能基准
pnpm bench

# 构建应用
pnpm build

# 预览构建产物
pnpm preview

# Electron 冒烟验证
pnpm smoke:electron

# Linux 打包（AppImage / deb / rpm，需系统安装 rpm 工具；deb 需 libcrypt.so.1）
pnpm dist:linux

# Linux AppImage 打包（Fedora 本机免装 libxcrypt-compat 推荐）
pnpm dist:linux:appimage

# Linux 目录产物（用于快速验证）
pnpm dist:linux:dir

# Windows NSIS 安装包构建（通常在 Windows CI 执行）
pnpm dist:win
```

### 发布安装包矩阵（GitHub Releases）

打 `v*` Tag 后，GitHub Actions 会自动产出全部 4 种安装包：

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| Windows (x64) | `LitheDesk-*-setup.exe` | NSIS 安装包（简体中文 / 英文） |
| Linux (通用免安装) | `LitheDesk-*.AppImage` | 赋执行权限即可直接运行（Fedora / Ubuntu 等通用） |
| Fedora / RHEL | `lithedesk-*.rpm` | 原生包：`sudo dnf install ./lithedesk-*.rpm` |
| Debian / Ubuntu | `lithedesk_*.deb` | 原生包：`sudo apt install ./lithedesk_*.deb` |

## 文档导航

- [SPEC.md](./SPEC.md)：权威技术规范（定位、安全模型、持久化、离线锁、AI/RAG/导出协议、性能预算）
- [ROADMAP.md](./ROADMAP.md)：阶段一至阶段四里程碑与交付状态
- [CONTRIBUTING.md](./CONTRIBUTING.md)：本地环境、`jj` + Forgejo PR 流程、开源协议与 `$TMPDIR` 规范
- [docs/PERFORMANCE_BENCHMARK.md](./docs/PERFORMANCE_BENCHMARK.md)：首版性能基准说明与实测基线表
- [docs/RELEASE_CHECKLIST.md](./docs/RELEASE_CHECKLIST.md)：发版前 10 项核对清单
- [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)：第三方开源依赖声明

## 许可证

本项目采用 **MIT** 许可协议。所有运行时与开发期依赖均须通过 `pnpm check:licenses` 白名单审计，详情见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
