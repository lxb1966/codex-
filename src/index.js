#!/usr/bin/env node
// MCP 服务端入口：把 balance_query 工具暴露给 Codex。
// 这个文件通常不用改；要改的是 providers/ 下的请求和字段映射。

import { loadConfig } from "./config.js";
import { createServer } from "./mcp.js";
import { queryBalance, listProviderIds } from "./providers/index.js";
import { formatBalance } from "./format.js";

const tools = [
  {
    name: "balance_query",
    description:
      "查询 Codex 中转站账户余额，返回总额度、已用额度、剩余额度（已归一成统一货币单位）。只读操作，不消耗额度、不影响调用配额。",
    inputSchema: {
      type: "object",
      properties: {
        provider: {
          type: "string",
          description: `可选，强制指定接口类型。可选值：${listProviderIds().join(", ")}。留空则用 config.json 的 provider（默认 auto 自动探测）。`,
        },
        format: {
          type: "string",
          enum: ["text", "json"],
          description: "输出格式，默认 text；json 便于程序二次处理。",
        },
      },
    },
    handler: async (args = {}) => {
      // TODO(codex): 若需要「按 provider 覆盖不同 baseUrl/token」，
      // 在这里做配置合并（例如 cfg = { ...cfg, ...cfg[args.provider] }）。
      const cfg = loadConfig();
      const balance = await queryBalance(cfg, { provider: args.provider });

      return args.format === "json" ? balance : formatBalance(balance);
    },
  },
];

createServer({
  name: "codex-balance",
  version: "0.1.0",
  tools,
});
