/**
 * MCP server 的 `instructions` 常量（报告 44 §2.1 B7）：
 * 必须覆盖全部八工具名与两个环境变量开关——漏工具 = 宿主 agent 不知道该工具有的用。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MCP_SERVER_INSTRUCTIONS } from '../src/mcp/instructions.js';

test('MCP_SERVER_INSTRUCTIONS 覆盖全部八个工具名', () => {
  for (const tool of [
    'parse_emuera_log',
    'profile_project',
    'read_erb_file',
    'lookup_reference',
    'search_reference',
    'lookup_knowledge',
    'search_knowledge',
    'setting_help',
  ]) {
    assert.ok(MCP_SERVER_INSTRUCTIONS.includes(tool), `instructions 缺工具名 ${tool}`);
  }
});

test('MCP_SERVER_INSTRUCTIONS 说明只读边界与两个环境变量开关', () => {
  assert.ok(MCP_SERVER_INSTRUCTIONS.includes('read-only'), '缺只读声明');
  assert.ok(MCP_SERVER_INSTRUCTIONS.includes('ERA_HARNESS_MCP_ROOTS'), '缺范围限定开关');
  assert.ok(MCP_SERVER_INSTRUCTIONS.includes('ERA_HARNESS_REFERENCE_ONLINE'), '缺离线开关');
});
