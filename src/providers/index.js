// provider 注册表 + 调度。
//
// 每个 provider 模块默认导出一个对象，契约如下：
//   {
//     id: string,                       // 唯一标识，同时也是 provider 参数可选值
//     label: string,                    // 人读的名称
//     canProbe(cfg): boolean,           // 当前配置是否具备调用条件
//     query(cfg): Promise<Balance>      // 真正发请求 + 归一化
//   }
//
// Balance 规范化结构（所有 provider 必须返回这个形状）：
//   {
//     provider: string,                 // provider id
//     currency: "USD" | "CNY" | ...,
//     total: number | null,             // 总额度，站点不提供就填 null
//     used: number | null,              // 已用
//     remaining: number | null,         // 剩余（关键字段，尽量填出来）
//     note?: string,                    // 单位换算说明等
//     fetchedAt: string,                // ISO 时间
//     raw: unknown                      // 原始响应，便于排查
//   }

import newapi from "./newapi.js";
import openaiBilling from "./openai-billing.js";
import custom from "./custom.js";

const registry = new Map([newapi, openaiBilling, custom].map((p) => [p.id, p]));

// 参与 auto 探测的顺序（custom 必须显式指定，否则不知道该请求哪个路径）
const PROBE_ORDER = ["newapi", "openai-billing"];

export function listProviderIds() {
  return [...registry.keys()];
}

export function getProvider(id) {
  const p = registry.get(id);
  if (!p) {
    throw new Error(`未知 provider：${id}。可选值：${listProviderIds().join(", ")}`);
  }
  return p;
}

export async function queryBalance(cfg, { provider } = {}) {
  const want = String(provider || cfg.provider || "auto").trim();

  if (want !== "auto") {
    return normalize(await getProvider(want).query(cfg), want);
  }

  const failures = [];
  for (const id of PROBE_ORDER) {
    const p = getProvider(id);
    if (!p.canProbe(cfg)) {
      failures.push(`${id}: 配置不完整，已跳过`);
      continue;
    }
    try {
      return normalize(await p.query(cfg), id);
    } catch (err) {
      process.stderr.write(`[codex-balance] 探测 ${id} 失败：${err.message}\n`);
      failures.push(`${id}: ${err.message}`);
    }
  }

  throw new Error(
    `自动探测全部失败，请在 config.json 里显式指定 provider（或用 custom 自定义）：\n- ${failures.join("\n- ")}`
  );
}

// 兜底补齐字段，避免某个 provider 漏填导致下游报错
function normalize(balance, id) {
  return {
    provider: balance?.provider || id,
    currency: balance?.currency || "USD",
    total: numOrNull(balance?.total),
    used: numOrNull(balance?.used),
    remaining: numOrNull(balance?.remaining),
    note: balance?.note,
    fetchedAt: balance?.fetchedAt || new Date().toISOString(),
    raw: balance?.raw ?? null,
  };
}

function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
