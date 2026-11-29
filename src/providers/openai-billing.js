// OpenAI 官方计费接口，以及兼容实现了 dashboard/billing 的中转站。
// 注意：大部分第三方中转站没实现这两个接口（会返回 404 / HTML），
// 所以 auto 探测默认把它排在 newapi 之后，探测失败会自动降级。

import { request } from "../http.js";

export default {
  id: "openai-billing",
  label: "OpenAI billing（/dashboard/billing/*）",

  canProbe: (cfg) => Boolean(cfg.baseUrl && (cfg.apiKey || cfg.accessToken)),

  async query(cfg) {
    const token = cfg.apiKey || cfg.accessToken;
    const headers = { Authorization: `Bearer ${token}` };

    // TODO(codex): 如果站点要求额外组织头，例如 "OpenAI-Organization"，在这里补
    const sub = await request(cfg, { method: "GET", path: "/dashboard/billing/subscription", headers });

    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
    const end = now.toISOString().slice(0, 10);

    const usage = await request(cfg, {
      method: "GET",
      path: `/dashboard/billing/usage?start_date=${start}&end_date=${end}`,
      headers,
    });

    // TODO(codex): 字段核对。
    // 官方：subscription.hard_limit_usd = 总额度；usage.total_usage 单位是「美分」
    const total = toNumOrNull(sub.data?.hard_limit_usd ?? sub.data?.system_hard_limit_usd);
    const used = toNumOrNull(usage.data?.total_usage);
    const usedUsd = used === null ? null : used / 100;

    return {
      provider: "openai-billing",
      currency: "USD",
      total,
      used: usedUsd,
      remaining: total !== null && usedUsd !== null ? total - usedUsd : null,
      note: `用量统计区间 ${start} ~ ${end}`,
      fetchedAt: new Date().toISOString(),
      raw: { subscription: sub.data, usage: usage.data },
    };
  },
};

function toNumOrNull(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
