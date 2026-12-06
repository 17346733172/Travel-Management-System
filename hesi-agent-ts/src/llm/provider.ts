import {
  createModels,
  createProvider,
  type Model,
  type MutableModels,
} from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import type { AppConfig } from "../config.js";

export interface AgentModelBundle {
  models: MutableModels;
  model: Model<"openai-completions">;
}

/**
 * 基于 @earendil-works/pi-ai 注册自定义 OpenAI 兼容 Provider（支持 DeepSeek、阿里云百炼 Qwen 等）。
 * 未配置 LLM_API_KEY 时返回 null，由上层切换至离线确定性降级引擎。
 */
export function createAgentModelBundle(cfg: AppConfig): AgentModelBundle | null {
  if (!cfg.llmApiKey.trim()) {
    return null;
  }

  const model: Model<"openai-completions"> = {
    id: cfg.llmModel,
    name: cfg.llmModel,
    api: "openai-completions",
    provider: "custom-openai",
    baseUrl: cfg.llmBaseUrl,
    reasoning: false,
    input: ["text"],
    contextWindow: 64000,
    maxTokens: 2048,
    samplingParams: {
      temperature: 0.15,
    },
    cost: {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    },
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      maxTokensField: "max_tokens",
      supportsStrictMode: false,
    },
  };

  const provider = createProvider({
    id: "custom-openai",
    name: "Custom OpenAI Compatible",
    baseUrl: cfg.llmBaseUrl,
    auth: {
      apiKey: {
        name: "LLM_API_KEY",
        resolve: async () => ({
          auth: { apiKey: cfg.llmApiKey },
          source: "LLM_API_KEY",
        }),
      },
    },
    models: [model],
    api: openAICompletionsApi(),
  });

  const models = createModels();
  models.setProvider(provider);

  return { models, model };
}
