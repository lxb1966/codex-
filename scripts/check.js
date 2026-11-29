#!/usr/bin/env node
// 命令行自测：不走 MCP，直接查一次余额，用来快速验证配置和字段映射对不对。
//
//   node scripts/check.js
//   node scripts/check.js newapi
//   node scripts/check.js custom --json

import { loadConfig } from "../src/config.js";
import { queryBalance, listProviderIds } from "../src/providers/index.js";
import { formatBalance } from "../src/format.js";

const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const provider = argv.find((a) => !a.startsWith("--"));

const cfg = loadConfig();

if (!cfg.baseUrl) {
  console.error("✗ 未配置 baseUrl。请复制 config.example.json 为 config.json 并填写。");
  process.exit(1);
}

if (!asJson) {
  console.log(`→ baseUrl: ${cfg.baseUrl}`);
  console.log(`→ provider: ${provider || cfg.provider}（可选：auto, ${listProviderIds().join(", ")}）`);
}

try {
  const balance = await queryBalance(cfg, { provider });
  console.log(asJson ? JSON.stringify(balance) : "\n" + formatBalance(balance));
} catch (err) {
  console.error(`\n✗ ${err.message}`);
  console.error("\n排查建议：");
  console.error("  1. baseUrl 是否只填站点根地址（不要带 /v1 或 /api）");
  console.error("  2. /api/user/self 需要「系统访问令牌 access_token」，不是 sk- Key");
  console.error("  3. 站点接口不一样就用 provider: \"custom\" + custom 字段映射");
  process.exit(2);
}
