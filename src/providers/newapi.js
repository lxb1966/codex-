// 常见中转站：one-api / new-api / done-hub / veloera 一系
//
// 关键坑：这类站点的 /api/user/self 要的是「系统访问令牌 access_token」
// （登录后在 个人设置 → 生成系统访问令牌），不是 sk- 开头的 API Key。
// 拿 sk- 去调通常会返回 { success: false, message: "无权进行此操作..." }。

import { request } from "../http.js";

// one-api 默认 500000 quota = 1 USD；部分站点改成 1000000 或按 model ratio 计算
const DEFAULT_QUOTA_PER_USD = 500000;

function isApiVibeCoding(cfg) {
  return /(^|\.)apiclaude\.cc$/i.test(new URL(cfg.baseUrl).hostname);
}

export default {
  id: "newapi",
  label: "one-api / new-api 系（/api/user/self）",

  canProbe: (cfg) => Boolean(cfg.baseUrl && (cfg.accessToken || cfg.apiKey)),

  async query(cfg) {
    const token = cfg.accessToken || cfg.apiKey;

    if (isApiVibeCoding(cfg)) {
      if (!token || /^sk-/i.test(token)) {
        throw new Error("apiclaude.cc 的余额页面需要网页登录 Access Token；sk- API Key 只能调用模型，不能查询账户余额。请从浏览器登录会话中配置 CODEX_BALANCE_ACCESS_TOKEN。");
      }
      const { data } = await request(cfg, {
        method: "GET",
        path: "/api/v1/auth/me",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data?.code === "INVALID_TOKEN") {
        throw new Error("apiclaude.cc 返回 INVALID_TOKEN：当前令牌不是网页登录 Access Token，或已过期。");
      }
      const user = data?.data?.user ?? data?.user ?? data?.data ?? data;
      const remaining = toNum(user?.balance ?? user?.quota ?? user?.remaining_balance);
      if (!Number.isFinite(remaining) || remaining === 0) {
        throw new Error("已连接 apiclaude.cc，但 /auth/me 没有返回余额字段；需要从余额页面网络请求确认实际字段。");
      }
      return {
        provider: "apiclaude",
        currency: "USD",
        total: null,
        used: null,
        remaining,
        note: "apiclaude.cc 账户余额",
        fetchedAt: new Date().toISOString(),
        raw: data,
      };
    }

    const { data } = await request(cfg, {
      method: "GET",
      path: "/api/user/self",
      headers: { Authorization: `Bearer ${token}` },
    });

    // TODO(codex): 按你站点真实返回核对下面两行。
    // 典型返回：{ success: true, message: "", data: { id, username, quota, used_quota, request_count } }
    // 少数站点多包一层：{ data: { data: {...} } }
    if (data?.success === false) {
      throw new Error(`站点返回失败：${data?.message || "未知原因（多半是 token 类型不对）"}`);
    }
    const user = data?.data?.data ?? data?.data ?? data;
    if (!user || typeof user !== "object") {
      throw new Error("返回结构非预期，可能是接口路径或鉴权头需要调整");
    }

    // TODO(codex): 字段名核对。常见别名：quota / balance / remain_quota
    const remainingQuota = toNum(user.quota ?? user.remain_quota ?? user.balance);
    const usedQuota = toNum(user.used_quota ?? user.used);

    // TODO(codex): 换算比。优先读站点自带字段，没有再用默认值。
    const perUsd = toNum(user.quota_per_unit) || DEFAULT_QUOTA_PER_USD;

    return {
      provider: "newapi",
      currency: "USD",
      remaining: remainingQuota / perUsd,
      used: usedQuota / perUsd,
      total: (remainingQuota + usedQuota) / perUsd,
      note: `quota 换算 ${perUsd} : 1 USD（如显示异常请改 DEFAULT_QUOTA_PER_USD）`,
      fetchedAt: new Date().toISOString(),
      raw: data,
    };
  },
};

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
