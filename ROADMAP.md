# LitheDesk 路线图（ROADMAP）

本文档定义 LitheDesk 阶段一至阶段四的里程碑、交付清单与验收标准。当前状态：**阶段一（MVP 纯净写作底座）**。

## 阶段一：纯净写作底座与安全外壳（v0.1.x）

**目标**：建立可日常打开、编辑、自动保存并严格遵守离线安全与开源协议红线的桌面端写作工作台。

### 交付清单
- Electron + `electron-vite 6` + Vite 7 + React 19 + TypeScript + TipTap v3 开源核心工程骨架。
- 严格安全模型：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、严格 CSP、`will-navigate` / `setWindowOpenHandler` 拦截。
- `lithe-asset://` 安全协议与防 `../` 路径穿越校验。
- 主进程纯离线安全锁（默认开启、零遥测、仅放行 loopback 与可选 RFC1918 局域网段）。
- 纯净 `.md`（GFM 无损子集）+ 同级 `assets/<doc-slug>/` 持久化；支持工作文件夹与单文件打开；不注入 YAML frontmatter。
- `.lithedesk/workspace.json` 与 `userData/app-state.json` 元数据分离 + 原子写入机制。
- 性能预算基线常量（`src/shared/metrics.ts`）与首版权威文档（`SPEC.md`、`ROADMAP.md`、`README.md`）。
- 许可证审计门禁 `pnpm check:licenses` 与基础自动化测试/冒烟脚本。

### 验收标准
- `pnpm typecheck`、`pnpm test`、`pnpm check:licenses` 全部通过。
- `pnpm build` 成功产出可执行应用，Electron 冒烟检查（`pnpm smoke:electron`）通过。
- 默认离线模式下公网请求被拦截，本地回环与 `lithe-asset://` 正常。
- 反复编辑与自动保存不向 `.md` 注入 frontmatter，且异常中断不损坏原文件。

---

## 阶段二：本地与私有化 AI 协作（v0.2.x）

**目标**：在不破坏纯离线默认策略的前提下，提供可控、可回退的 AI 写作辅助体验。

### 交付清单
- Ollama 本地端点（`127.0.0.1:11434`）自动探测、状态指示与中文引导。
- OpenAI 兼容端点配置界面（Base URL、Model、可选 API Key），受纯离线安全锁统一管控。
- 划词悬浮流式 Diff 对比卡片（润色、改写、扩写、精简、语气调整）。
- 流式响应随时中断（AbortController）且不污染选区原文。
- 采纳修改采用单次 TipTap 事务，支持单步 `Ctrl+Z` 原子撤销。
- 右侧全文对话栏：围绕当前文档上下文问答与结构建议。

### 验收标准
- 未安装/未启动 Ollama 时给出清晰的中文引导，不报错崩溃。
- 流式生成可随时取消；确认采纳后一次 `Ctrl+Z` 可完整恢复原文。
- 所有 AI 请求均受主进程离线安全锁审计，默认不外发至公网。

---

## 阶段三：参考资料检索与规范化导出（v0.3.x）

**目标**：打通“本地参考资料 → 精准召回 → 正式成稿导出”的完整闭环。

### 交付清单
- `.docx`、`.pdf`、`.txt` 本地纯离线文本提取。
- 扫描版 PDF 低文本密度检测与明确告警。
- 短文直喂 + 超长文档本地 BM25 分块检索与引用溯源。
- 实时 Token 预算条与超额提示。
- “公文简洁版（GB/T 9704）”与“现代报告版”双导出模板。
- 内置思源黑体/思源宋体 WOFF2 兜底 + 一键映射本机国标字体（`仿宋_GB2312`、`黑体`、`楷体_GB2312`、`方正小标宋`）。

### 验收标准
- 10 MB 参考文件解析 + BM25 索引建立目标 `< 1.5 s`（实测后校准预算）。
- 10,000 字 + 10 张图片导出目标 `< 3.0 s`（实测后校准预算）。
- 扫描 PDF 能准确告警而非静默返回空结果。
- 安装包中不包含任何商用字体文件，许可证门禁持续通过。

---

## 阶段四：性能实测校准与开源打磨（v1.0.x）

**目标**：完成全链路端到端基准测试，补齐跨平台打包、文档与社区协作流程。

### 交付清单
- 建立冷启动、万字输入延迟、保存落盘、BM25 检索、导出与 RSS 内存的自动化基准报告，校准 `PERFORMANCE_BUDGETS`。
- 跨平台构建与安装包验证（Linux / macOS / Windows 按优先级推进）。
- 完善用户手册、FAQ、贡献指南（`CONTRIBUTING.md`）与开源发布检查清单。

### 验收标准
- 关键路径性能指标有可复现的实测基线与前后对照。
- 连续长时间写作无明显内存泄漏，RSS 稳定在预算范围内。
- 文档、测试与许可证审计齐全，满足公开发布标准。
