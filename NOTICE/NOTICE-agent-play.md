# 第三方设计参考声明：agent-play-plugin

本文件声明本项目（VS Code 版 era harness）在「跨调用驱动引擎会话（`era_drive`）」「自测模式（`era_verify` 的 smoke / fuzz）」「读数时刻 / 来源 / 旧读数三件套措辞」「输出预算与日志增量读」等设计上参考的上游项目、许可与边界。

**本项目未复制该项目的任何源代码。** 相关实现（`era-harness-plugin/src/core/era/` 下的 `driver-session.ts`、`driver-registry.ts`、`driver-report.ts`、`selftest.ts`、`clidebug-proto.ts`、`reading-stamp.ts`、`output-budget.ts`、`log-incremental.ts`、`window.ts` 等）均为独立编写的纯 TypeScript 代码，只借鉴其**设计语义与事实性约定**（`--CliDebug` 协议用法、动作后实时 `state` 复核与 `moved` / `settled` 判据、丢键重试双判据、共享读数的 age / provenance / stale 纪律、输出预算常量与「省略 N 字符」标注、`emuera.config` 剪贴板两键实测事实）。

## 来源

| 项 | 内容 |
|---|---|
| 上游仓库 | <https://gitgud.io/mrpopsalot/agent-play-plugin>（DSH / Cordis 插件形态） |
| 版本 | 单 commit `54af37d`（2026-11-17 `initial commit`；无 tag） |
| 核对时间 | 2027-01-02（只读镜像调研，报告见工作区 `知识库/43-agent-play-plugin借鉴报告.md`） |
| 许可 | **WTFPL**（Do What The Fuck You Want To Public License，无署名义务；见上游 `LICENSE`） |
| 用到了什么 | 仅设计语义与事实性约定（无代码复制、无资源复制、无运行时依赖引入）：4 工具回合流程、`sync` 只读不消耗回合、动作后 `<state-after>` 实时复核、超时返回实时读并标 `settled=false`、丢键双判据（状态 + 画面文本都未变才重试）、会话按属主登记与 `abandon`、共享 / 残留读数的陈旧标记、输出预算常量、日志增量读取、`emuera.config` 剪贴板两键实测事实 |
| 本仓落点 | `era-harness-plugin/src/core/era/{driver-session,driver-registry,driver-report,selftest,clidebug-proto,reading-stamp,output-budget,log-incremental,verify-boot,window}.ts`；`src/core/task/tools/handlers/{EraDriveToolHandler,EraVerifyToolHandler}.ts`；`src/core/prompts/system-prompt/tools/era_drive.ts` |
| 与上游的差异 | 本仓补了上游缺位的审批边界（每次调用需用户当面确认、yolo 也不放行、子代理禁用）、按任务属主隔离与并发上限、与 `run_game` / `era_verify` 的互斥、显式 `allow_progress=true` 才允许 smoke / fuzz 写盘 |

## 许可兼容性

WTFPL 极宽松、无署名要求，与本仓库自有代码许可 **MITNC-1.1**（见根 `LICENSE`）兼容。本声明按仓库惯例为来源可追溯而保留；若将来有任何来自上游的代码或数据被复制进本仓库，须按 WTFPL 原文随附其许可文本并更新本文件。

## 如何更新 / 复核

```bash
# 只读比对上游是否有新提交（不 push、不改本仓）
git ls-remote https://gitgud.io/mrpopsalot/agent-play-plugin.git refs/heads/*
```

上游有变动时，只复核本声明「用到了什么」一列对应部分的语义是否仍成立，并把结论回写工作区 `知识库/40-上游与引用源台账.md` 与 `知识库/43-agent-play-plugin借鉴报告.md`。
