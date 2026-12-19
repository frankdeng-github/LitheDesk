# 首版性能基准（PERFORMANCE_BENCHMARK）

本文档记录 LitheDesk 关键路径的性能预算与实测基线，由 `pnpm bench`（`scripts/bench-performance.mjs`）产出。

## 测试环境说明

- **日期**：`2026-12-19T11:25:42.091Z`
- **Node**：`v22.23.4`
- **平台**：`linux x64`
- **命令**：`pnpm bench`
- **预算来源**：`src/shared/metrics.ts`（`PERFORMANCE_BUDGETS`）与 [SPEC.md](../SPEC.md) 第 9 节
- **原始报告**：`outputs/phase4-2026-12-19/benchmark-report.md`（不提交进 Git）

## 基准结果总表

| 基准项 | 实测结果 | 性能预算 | 状态 |
| --- | --- | --- | --- |
| 冷启动耗时 (3次) | min `217.00 ms` / med `218.00 ms` / max `227.00 ms` | `< 2500 ms` | ✅ PASS |
| RSS 内存 (3次) | min `175.7 MB` / med `179.3 MB` / max `181.6 MB` | `< 350 MB` | ✅ PASS |
| 10,000字 `.md` 原子落盘 (10次) | min `0.16 ms` / med `0.31 ms` / max `1.11 ms` | `< 50 ms` | ✅ PASS |
| 10,000字 + 10图 `.docx` 导出 | `30.10 ms`（10.2 KB） | `< 3000 ms` | ✅ PASS |
| 1MB+ 中文切块 + BM25 建索引与检索 | `37.52 ms`（1.14 MB, 503 块, 503 命中） | `< 1500 ms` | ✅ PASS |
| 2,000字中文段落 Diff | `0.18 ms`（same=18, +3, -2） | `< 16 ms` | ✅ PASS |

## 复现方式

```bash
pnpm bench
```

如需记录前后对照，请将每次 `pnpm bench` 的原始 JSON/文本报告保存至 `outputs/<任务-日期>/`（不提交进 Git），并保持输入规模、并发与缓存状态一致。
