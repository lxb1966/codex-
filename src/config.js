// 配置加载：环境变量 > 项目根 config.json > 默认值。
// 密钥支持 "env:VAR_NAME" 形式，避免明文写进文件。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const DEFAULTS = {
  provider: "auto",   // auto | newapi | openai-billing | custom
  baseUrl: "",        // 中转站根地址，例如 https://relay.example.com
  apiKey: "",         // sk- 开头的调用密钥
  accessToken: "",    // 站点「系统访问令牌」，部分接口需要它而不是 apiKey
  timeoutMs: 15000,
  custom: null,       // 自定义字段映射，见 config.example.json
};

const ENV_MAP = {
  CODEX_BALANCE_PROVIDER: "provider",
  CODEX_BALANCE_BASE_URL: "baseUrl",
  CODEX_BALANCE_API_KEY: "apiKey",
  CODEX_BALANCE_ACCESS_TOKEN: "accessToken",
  CODEX_BALANCE_TIMEOUT_MS: "timeoutMs",
};

export function loadConfig() {
  const cfg = { ...DEFAULTS, ...readConfigFile() };

  for (const [envName, key] of Object.entries(ENV_MAP)) {
    const raw = process.env[envName];
    if (raw === undefined || raw === "") continue;
    cfg[key] = key === "timeoutMs" ? Number(raw) || DEFAULTS.timeoutMs : raw;
  }

  cfg.baseUrl = String(cfg.baseUrl || "").trim().replace(/\/+$/, "");
  cfg.apiKey = resolveSecret(cfg.apiKey);
  cfg.accessToken = resolveSecret(cfg.accessToken);
  cfg.provider = String(cfg.provider || "auto").trim();

  return cfg;
}

function readConfigFile() {
  // TODO(codex): 如果希望支持 .env 文件或多环境（dev/prod），在这里扩展读取逻辑
  const file = path.join(ROOT, "config.json");
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`config.json 解析失败：${err.message}`);
  }
}

// 支持 "env:CODEX_BALANCE_ACCESS_TOKEN" 这种间接引用
function resolveSecret(value) {
  if (typeof value !== "string") return "";
  const m = /^env:(.+)$/.exec(value.trim());
  if (!m) return value.trim();
  return (process.env[m[1]] || "").trim();
}
