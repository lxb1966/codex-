// 统一 HTTP 层：超时、URL 拼接、错误信息归一。
// 为什么不用 new URL(path, base)：baseUrl 带子路径（https://x.com/relay）时会被吃掉前缀。

export async function request(cfg, { method = "GET", path, headers = {}, body } = {}) {
  if (!cfg.baseUrl) {
    throw new Error(
      "未配置 baseUrl。请在项目根 config.json 填写，或设置环境变量 CODEX_BALANCE_BASE_URL。"
    );
  }
  if (!path) throw new Error("request 缺少 path");

  const url = joinUrl(cfg.baseUrl, path);

  // TODO(codex): 如果你的中转站需要特殊请求头（User-Agent / X-Api-Version 等），加在这里
  const finalHeaders = {
    Accept: "application/json",
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...headers,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs || 15000);

  try {
    const res = await fetch(url, {
      method: method.toUpperCase(),
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!res.ok) {
      throw new Error(
        `${method.toUpperCase()} ${url} -> HTTP ${res.status}：${preview(data)}`
      );
    }
    return { status: res.status, data };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`请求超时（${cfg.timeoutMs}ms）：${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function joinUrl(base, p) {
  const b = String(base).replace(/\/+$/, "");
  const q = String(p).startsWith("/") ? String(p) : `/${p}`;
  return b + q;
}

function preview(data) {
  const s = typeof data === "string" ? data : JSON.stringify(data);
  return String(s || "").replace(/\s+/g, " ").slice(0, 240);
}

// 常用的点路径取值：pick(obj, "data.list.0.balance")
export function pick(obj, dotPath) {
  if (!dotPath) return undefined;
  return String(dotPath)
    .split(".")
    .reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}
