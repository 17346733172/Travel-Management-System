import Fastify from "fastify";
import { runAgentChat } from "./agent/runner.js";
import { getConfig } from "./config.js";
import type { AgentChatRequest } from "./types/contracts.js";

function formatSsePacket(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export function buildServer() {
  const app = Fastify({
    logger: false,
    bodyLimit: 15 * 1024 * 1024, // 兼容前端上传 Base64 截图
  });

  app.get("/health", async () => {
    const cfg = getConfig();
    return {
      status: "ok",
      service: "hesi-agent",
      runtime: "pi-sdk-ts",
      port: cfg.port,
      llm_configured: Boolean(cfg.llmApiKey.trim()),
      vlm_configured: Boolean(cfg.vlmApiKey.trim()),
      amap_configured: Boolean(cfg.amapApiKey.trim()),
    };
  });

  app.post<{ Body: AgentChatRequest }>("/agent/chat", async (request, reply) => {
    const cfg = getConfig();
    const secretHeader = String(request.headers["x-agent-secret"] ?? "");
    if (secretHeader !== cfg.agentInternalSecret) {
      return reply.code(401).send({ detail: "Invalid internal agent secret" });
    }

    const body = request.body;
    if (!body || typeof body.message !== "string" || !body.user_context?.user_id) {
      return reply.code(400).send({ detail: "Invalid request payload" });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    const emitSse = (event: string, data: unknown) => {
      if (!raw.writableEnded) {
        raw.write(formatSsePacket(event, data));
      }
    };

    try {
      await runAgentChat(body, emitSse);
    } catch (err) {
      const msg = `Agent 处理失败：${err instanceof Error ? err.message : String(err)}`;
      emitSse("token", { delta: msg });
      emitSse("done", {
        error: err instanceof Error ? err.message : String(err),
        full_text: msg,
      });
    } finally {
      if (!raw.writableEnded) {
        raw.end();
      }
    }
  });

  return app;
}

const isMainModule =
  import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}` ||
  process.argv[1]?.endsWith("index.ts") ||
  process.argv[1]?.endsWith("index.js");

if (isMainModule) {
  const cfg = getConfig();
  const app = buildServer();
  app
    .listen({ host: "0.0.0.0", port: cfg.port })
    .then(() => {
      console.log(`[hesi-agent-ts] Pi SDK service listening on http://0.0.0.0:${cfg.port}`);
    })
    .catch((err) => {
      console.error("[hesi-agent-ts] Failed to start server:", err);
      process.exit(1);
    });
}
