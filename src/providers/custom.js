// 兜底方案：任何中转站都能接，只要在 config.json 的 custom 段里
// 声明「请求方式 + 字段路径」，不用改代码。
//
// 适合：自研中转站、接口路径不标准的站、返回结构奇葩的站。
// 用法：config.json → "provider": "custom" + custom 段（见 config.example.json）

import { request, pick } from "../http.js";

export default {
  id: "custom",
  label: "自定义 HTTP + 字段映射（config.json → custom）",

  canProbe: (cfg) => Boolean(cfg.baseUrl && cfg.custom && cfg.custom.path),

  async query(cfg) {
    const c = cfg.custom;
    if (!c) throw new Error("缺少 config.json 的 custom 配置段");

    // TODO(codex): 按目标站点文档确认 method / path / headers / body。
    // 占位符可用：{{apiKey}} {{accessToken}} {{baseUrl}}
    const { data } = await request(cfg, {
      method: (c.method || "GET").toUpperCase(),
      path: expand(c.path || "/api/balance", cfg),
      headers: expand(c.headers || {}, cfg),
      body: c.body ? expand(c.body, cfg) : undefined,
    });

    const fields = c.fields || {};
    const currency = readField(data, fields.currency) || "USD";

    // TODO(codex): 站点数值若带单位（积分/点数/分），用 scale 统一换算成货币。
    // 例如「1 元 = 100 积分」时 scale 填 0.01。
    const scale = Number.isFinite(Number(c.scale)) && Number(c.scale) !== 0 ? Number(c.scale) : 1;

    const remaining = toMoney(readField(data, fields.remaining), scale);
    const used = toMoney(readField(data, fields.used), scale);
    let total = toMoney(readField(data, fields.total), scale);

    // 站点只给其中一个时，互相推算
    if (total === null && remaining !== null && used !== null) total = remaining + used;
    if (remaining === null && total !== null && used !== null) total = total; // 保留，剩余留空

    return {
      provider: "custom",
      currency: String(currency),
      total,
      used,
      remaining,
      note: fields.remaining ? `字段映射自 ${fields.remaining}` : undefined,
      fetchedAt: new Date().toISOString(),
      raw: data,
    };
  },
};

function readField(data, dotPath) {
  return dotPath ? pick(data, dotPath) : undefined;
}

function toMoney(v, scale) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n * scale : null;
}

// 递归替换字符串里的 {{var}}；对象/数组都支持
function expand(value, cfg) {
  if (typeof value === "string") {
    return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
      if (key === "baseUrl") return cfg.baseUrl;
      return cfg[key] ?? "";
    });
  }
  if (Array.isArray(value)) return value.map((v) => expand(v, cfg));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(v, cfg)]));
  }
  return value;
}
