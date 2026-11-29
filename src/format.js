// 把规范化余额对象渲染成人/模型都容易读的文本。

const SYMBOL = { USD: "$", CNY: "¥", RMB: "¥", EUR: "€" };

export function formatBalance(r) {
  const sym = SYMBOL[r.currency] || "";
  const money = (n) =>
    n === null || n === undefined || Number.isNaN(Number(n))
      ? "未知"
      : `${sym}${Number(n).toFixed(4)}`;

  const lines = [
    `中转站余额 · ${r.provider}`,
    ...(r.total !== null ? [`  总额度   ${money(r.total)}`] : []),
    ...(r.used !== null ? [`  已用     ${money(r.used)}`] : []),
    `  剩余     ${money(r.remaining)}`,
  ];

  if (r.note) lines.push(`  备注     ${r.note}`);
  if (r.fetchedAt) lines.push(`  查询时间 ${r.fetchedAt}`);

  return lines.join("\n");
}
