import { getConfig } from "../config.js";
import type {
  CorpHotelsResponse,
  FinanceSummaryData,
  TravelStandardResponse,
} from "../types/contracts.js";

export interface KnowledgeSearchResponse {
  faqs: Array<{
    id: string;
    source: string;
    title: string;
    content: string;
    systemTag: string;
    priority: number;
    sourceUrl: string | null;
    score: number;
  }>;
  docs: Array<{
    id: string;
    source: string;
    title: string;
    content: string;
    systemTag: string;
    priority: number;
    sourceUrl: string | null;
    score: number;
  }>;
}

/** 封装受 x-internal-secret 保护的 hesi-api 内部业务接口客户端。 */
export class HesiInternalClient {
  private headers(): Record<string, string> {
    const cfg = getConfig();
    return {
      "Content-Type": "application/json",
      "x-internal-secret": cfg.agentInternalSecret,
    };
  }

  private base(): string {
    return getConfig().hesiApiBaseUrl.replace(/\/+$/, "");
  }

  async searchKnowledge(query: string, systemTag?: string | null): Promise<KnowledgeSearchResponse> {
    const payload: Record<string, unknown> = { query };
    if (systemTag) {
      payload.systemTag = systemTag;
    }
    const resp = await fetch(`${this.base()}/internal/ai/knowledge/search`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`hesi-api knowledge/search HTTP ${resp.status}`);
    }
    return (await resp.json()) as KnowledgeSearchResponse;
  }

  async getTravelStandard(userId: string, city?: string): Promise<TravelStandardResponse> {
    const params = new URLSearchParams({ userId });
    if (city) {
      params.set("city", city);
    }
    const resp = await fetch(`${this.base()}/internal/ai/travel-standard?${params.toString()}`, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`hesi-api travel-standard HTTP ${resp.status}`);
    }
    return (await resp.json()) as TravelStandardResponse;
  }

  async getCorpHotels(city: string, maxPrice?: number | null): Promise<CorpHotelsResponse> {
    const params = new URLSearchParams({ city });
    if (maxPrice !== undefined && maxPrice !== null && Number.isFinite(maxPrice)) {
      params.set("maxPrice", String(maxPrice));
    }
    const resp = await fetch(`${this.base()}/internal/ai/corp-hotels?${params.toString()}`, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`hesi-api corp-hotels HTTP ${resp.status}`);
    }
    return (await resp.json()) as CorpHotelsResponse;
  }

  async getFinanceSummary(userId: string): Promise<FinanceSummaryData> {
    const params = new URLSearchParams({ userId });
    const resp = await fetch(`${this.base()}/internal/ai/finance-summary?${params.toString()}`, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      throw new Error(`hesi-api finance-summary HTTP ${resp.status}`);
    }
    return (await resp.json()) as FinanceSummaryData;
  }
}

export const hesiClient = new HesiInternalClient();
