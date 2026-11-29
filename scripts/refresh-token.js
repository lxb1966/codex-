#!/usr/bin/env node
const refreshToken = process.env.CODEX_BALANCE_REFRESH_TOKEN;
const baseUrl = (process.env.CODEX_BALANCE_BASE_URL || 'https://apiclaude.cc').replace(/\/+$/, '');
if (!refreshToken) process.exit(2);
const res = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify({ refresh_token: refreshToken, retry_id: crypto.randomUUID() }),
});
const data = await res.json();
if (!res.ok || data.code !== 0 || !data.data?.access_token || !data.data?.refresh_token) process.exit(1);
console.log(JSON.stringify({ access_token: data.data.access_token, refresh_token: data.data.refresh_token || refreshToken }));
