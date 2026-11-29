// 极简 MCP（Model Context Protocol）stdio 服务端，零依赖。
// 只实现 Codex 实际会用到的方法：initialize / tools/list / tools/call / ping。
// 协议：每行一条 JSON-RPC 2.0 消息（newline-delimited JSON）。
// 一般不需要改这个文件，除非你要加 resources / prompts 能力。

import readline from "node:readline";

export function createServer({ name, version, tools }) {
  const write = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");

  async function handle(req) {
    const { id, method, params } = req;

    const reply = (result) => write({ jsonrpc: "2.0", id, result });
    const fail = (code, message) => write({ jsonrpc: "2.0", id, error: { code, message } });

    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: params?.protocolVersion || "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name, version },
        });

      // 通知类消息没有 id，不需要回复
      case "notifications/initialized":
      case "notifications/cancelled":
        return;

      case "ping":
        return reply({});

      case "tools/list":
        return reply({
          tools: tools.map(({ name: n, description, inputSchema }) => ({
            name: n,
            description,
            inputSchema: inputSchema || { type: "object", properties: {} },
          })),
        });

      case "tools/call": {
        const tool = tools.find((t) => t.name === params?.name);
        if (!tool) return fail(-32602, `unknown tool: ${params?.name}`);
        try {
          const out = await tool.handler(params?.arguments || {});
          const text = typeof out === "string" ? out : JSON.stringify(out, null, 2);
          return reply({ content: [{ type: "text", text }] });
        } catch (err) {
          // 业务错误回给模型看，不要直接让进程崩
          return reply({
            content: [{ type: "text", text: `查询失败：${err.message}` }],
            isError: true,
          });
        }
      }

      default:
        return fail(-32601, `method not found: ${method}`);
    }
  }

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on("line", (line) => {
    const raw = line.trim();
    if (!raw) return;

    let req;
    try {
      req = JSON.parse(raw);
    } catch {
      return; // 非 JSON 的行直接忽略，避免污染 stdout 协议流
    }

    // 没有 id 的是通知，处理完不回包
    handle(req).catch((err) => {
      if (req.id === undefined) return;
      write({ jsonrpc: "2.0", id: req.id, error: { code: -32603, message: String(err?.message || err) } });
    });
  });

  // stdout 被 MCP 协议占用，日志只能走 stderr
  process.on("uncaughtException", (err) => {
    process.stderr.write(`[codex-balance] uncaught: ${err?.stack || err}\n`);
  });
}
