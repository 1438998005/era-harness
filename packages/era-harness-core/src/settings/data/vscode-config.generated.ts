// ⛔ 本文件由 packages/era-harness-core/scripts/build-settings-catalog.ts 生成，不要手改。
// 重新生成：cd packages/era-harness-core && npm run build:settings
// 来源：package.json 的 contributes.configuration.properties
import type { SettingRecord } from '../types.js';

export const VSCODE_CONFIG_SETTINGS: SettingRecord[] = [
  {
    key: 'eraHarness.erabasic.languageOwner',
    title: 'languageOwner',
    summary: '`.erb/.erh` 的语法归属，三选一。era：由 era harness 的语言声明提供，禁用/卸载即归还 Ruby；sasami：交给 sasami.erabasic（会写入用户级 files.associations）；off：关闭 EraBasic 着色（绑到内置 Ruby 保留原版配色，补全/跳转/符号同时失效）。不确定时保持 era。',
    valueType: '"era" | "sasami" | "off"',
    category: 'erabasic',
    storage: 'vscode-config:eraHarness.erabasic.languageOwner',
    source: 'vscode-config',
  },
  {
    key: 'eraHarness.erabasic.autoTakeover',
    title: 'autoTakeover',
    summary: '是否由 era harness 提供 .erb/.erh 的 EraBasic 补全/跳转/符号。关闭后只保留内置方法数据。语法高亮由「EraBasic 语言归属」（eraHarness.erabasic.languageOwner）控制，不在这里。',
    valueType: 'boolean',
    category: 'erabasic',
    storage: 'vscode-config:eraHarness.erabasic.autoTakeover',
    source: 'vscode-config',
  },
  {
    key: 'eraHarness.erabasic.indentCommentRow',
    title: 'indentCommentRow',
    summary: '整理 ERB 缩进时是否连 ; 注释行一起对齐到当前块深度。默认关闭：保持注释与字符画原有缩进不动。',
    valueType: 'boolean',
    category: 'erabasic',
    storage: 'vscode-config:eraHarness.erabasic.indentCommentRow',
    source: 'vscode-config',
  },
  {
    key: 'eraHarness.ui.hideBuiltinChatOnStartup',
    title: 'hideBuiltinChatOnStartup',
    summary: '每次 era harness 启动时自动关闭右侧辅助侧栏（VS Code 内置 Copilot 聊天默认停靠处）。注意会关闭整个辅助侧栏，若把其他视图放在右栏请关闭本项。',
    valueType: 'boolean',
    category: 'erabasic',
    storage: 'vscode-config:eraHarness.ui.hideBuiltinChatOnStartup',
    source: 'vscode-config',
  },
];
