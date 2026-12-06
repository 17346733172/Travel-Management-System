import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

export interface AppConfig {
  port: number;
  agentInternalSecret: string;
  hesiApiBaseUrl: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  vlmApiKey: string;
  vlmBaseUrl: string;
  vlmModel: string;
  amapApiKey: string;
  railwayApiUrl: string;
}

export function loadConfig(): AppConfig {
  const rawPort = Number(process.env.PORT ?? "8010");
  return {
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 8010,
    agentInternalSecret: (process.env.AGENT_INTERNAL_SECRET ?? "hesi-agent-internal-secret-dev").trim(),
    hesiApiBaseUrl: (process.env.HESI_API_BASE_URL ?? "http://localhost:3001/api").trim().replace(/\/+$/, ""),
    llmApiKey: (process.env.LLM_API_KEY ?? "").trim(),
    llmBaseUrl: (process.env.LLM_BASE_URL ?? "https://api.deepseek.com/v1").trim().replace(/\/+$/, ""),
    llmModel: (process.env.LLM_MODEL ?? "deepseek-chat").trim(),
    vlmApiKey: (process.env.VLM_API_KEY ?? "").trim(),
    vlmBaseUrl: (process.env.VLM_BASE_URL ?? "https://dashscope.aliyuncs.com/compatible-mode/v1").trim().replace(/\/+$/, ""),
    vlmModel: (process.env.VLM_MODEL ?? "qwen-vl-max").trim(),
    amapApiKey: (process.env.AMAP_API_KEY ?? "").trim(),
    railwayApiUrl: (process.env.RAILWAY_API_URL ?? "").trim(),
  };
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}
