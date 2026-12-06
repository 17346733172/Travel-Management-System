import { Agent, type AgentMessage, type StreamFn } from "@earendil-works/pi-agent-core";
import type { Api, AssistantMessage, Model, Usage } from "@earendil-works/pi-ai";
import { getConfig } from "../config.js";
import { runFallbackChat } from "../domain/fallback-engine.js";
import { createAgentModelBundle } from "../llm/provider.js";
import { extractVisionAndNormalize } from "../llm/vision.js";
import type { AgentChatRequest, SseEmitFn } from "../types/contracts.js";
import { buildSystemPrompt } from "./prompts.js";
import { createFinanceTool } from "./tools/finance-tool.js";
import { createPolicyTool } from "./tools/policy-tool.js";
import { createPrefillTool } from "./tools/prefill-tool.js";
import { createTripTool } from "./tools/trip-tool.js";
import { TurnContext } from "./turn-context.js";

const ZERO_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

function buildHistoryMessages(
  history: AgentChatRequest["history"],
  model: Model<Api>,
): AgentMessage[] {
  const recent = (history ?? []).slice(-6);
  const now = Date.now();
  return recent.map((m, idx): AgentMessage => {
    const ts = now - (recent.length - idx) * 1000;
    if (m.role === "assistant") {
      const msg: AssistantMessage = {
        role: "assistant",
        content: [{ type: "text", text: m.content }],
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: ZERO_USAGE,
        stopReason: "stop",
        timestamp: ts,
      };
      return msg;
    }
    return {
      role: "user",
      content: m.content,
      timestamp: ts,
    };
  });
}

export interface RunAgentChatOptions {
  /** 测试注入用：自定义 model 与 streamFn（例如 pi-ai 的 fauxProvider）。 */
  overrideLlm?: {
    model: Model<Api>;
    streamFn: StreamFn;
    forceFallback?: boolean;
  };
}

/** 执行单轮 AI Agent 对话，并通过 emitSse 实时推送 status / token / card / citation / done 事件。 */
export async function runAgentChat(
  req: AgentChatRequest,
  emitSse: SseEmitFn,
  options?: RunAgentChatOptions,
): Promise<void> {
  const cfg = getConfig();

  // 1. 前置 VLM 截图识别与文本归一化
  const { visionResult, normalizedQuery } = await extractVisionAndNormalize(
    req.message,
    req.images,
    (step) => emitSse("status", { step }),
  );

  // 2. 确定模型（支持外部测试注入或环境变量加载）
  let activeModel: Model<Api> | null = null;
  let activeStreamFn: StreamFn | null = null;

  if (options?.overrideLlm) {
    if (!options.overrideLlm.forceFallback) {
      activeModel = options.overrideLlm.model;
      activeStreamFn = options.overrideLlm.streamFn;
    }
  } else {
    const bundle = createAgentModelBundle(cfg);
    if (bundle) {
      activeModel = bundle.model;
      activeStreamFn = bundle.models.streamSimple.bind(bundle.models);
    }
  }

  // 3. 若未配置 LLM Key，直接走离线确定性降级引擎
  if (!activeModel || !activeStreamFn) {
    await runFallbackChat({ req, vision: visionResult, normalizedQuery, emitSse });
    return;
  }

  // 4. 初始化 Pi SDK Agent 与单轮上下文
  const ctx = new TurnContext({
    userContext: req.user_context,
    visionResult,
    rawMessage: req.message,
    onStatus: (step) => emitSse("status", { step }),
  });

  const systemPrompt = buildSystemPrompt(req.user_context, visionResult);
  const historyMessages = buildHistoryMessages(req.history, activeModel);
  const tools = [
    createPolicyTool(ctx),
    createTripTool(ctx),
    createPrefillTool(ctx),
    createFinanceTool(ctx),
  ];

  const agent = new Agent({
    initialState: {
      systemPrompt,
      model: activeModel,
      thinkingLevel: "off",
      tools,
      messages: historyMessages,
    },
    streamFn: activeStreamFn,
    toolExecution: "parallel",
    beforeToolCall: async (beforeCtx) => {
      // 只要同批 assistant toolCalls 中包含行程查询，立即注册跨工具屏障（不依赖 toolCall 排列顺序）
      const hasTripCall = beforeCtx.assistantMessage.content.some(
        (block) => block.type === "toolCall" && block.name === "plan_trip_or_query_travel",
      );
      if (hasTripCall) {
        ctx.registerPendingTrip();
      }
      return undefined;
    },
  });

  let fullText = "";
  let currentTurnSawToolCall = false;
  let needsSeparatorBeforeNextText = false;

  const unsubscribe = agent.subscribe((event) => {
    if (event.type === "turn_start") {
      currentTurnSawToolCall = false;
    } else if (event.type === "message_update") {
      const ame = event.assistantMessageEvent;
      if (ame.type === "toolcall_start") {
        currentTurnSawToolCall = true;
      } else if (ame.type === "text_delta" && ame.delta) {
        if (needsSeparatorBeforeNextText && fullText.length > 0 && !fullText.endsWith("\n")) {
          emitSse("token", { delta: "\n\n" });
          fullText += "\n\n";
        }
        needsSeparatorBeforeNextText = false;
        emitSse("token", { delta: ame.delta });
        fullText += ame.delta;
      }
    } else if (event.type === "turn_end") {
      if (currentTurnSawToolCall && fullText.length > 0) {
        needsSeparatorBeforeNextText = true;
      }
    }
  });

  let runError: string | null = null;
  try {
    emitSse("status", { step: "正在分析问题意图与关键参数..." });
    await agent.prompt(normalizedQuery || req.message);
    await agent.waitForIdle();
    if (agent.state.errorMessage) {
      runError = agent.state.errorMessage;
    }
  } catch (err) {
    runError = err instanceof Error ? err.message : String(err);
  } finally {
    unsubscribe();
    ctx.resolvePendingTrip();
  }

  // 若主模型调用失败且尚未产出正文，则无缝回退确定性离线引擎，确保服务可用性
  if ((runError || !fullText.trim()) && fullText.trim().length === 0) {
    await runFallbackChat({ req, vision: visionResult, normalizedQuery, emitSse });
    return;
  }

  if (ctx.intents.size === 0) {
    ctx.intents.add("chitchat");
  }

  for (const card of ctx.getOrderedCards()) {
    emitSse("card", card);
  }
  if (ctx.citations.length > 0) {
    emitSse("citation", { items: ctx.citations });
  }
  emitSse("done", {
    conversation_id: req.conversation_id ?? null,
    used_llm: true,
    intents: [...ctx.intents],
    full_text: fullText,
  });
}
