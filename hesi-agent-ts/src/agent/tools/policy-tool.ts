import type { AgentTool } from "@earendil-works/pi-agent-core";
import { obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import { hesiClient } from "../../clients/hesi-client.js";
import type { CitationItem } from "../../types/contracts.js";
import type { TurnContext } from "../turn-context.js";

export interface PolicySearchInput {
  query: string;
  system_tag?: string | null;
}

export interface PolicySearchOutput {
  found: boolean;
  authoritative_override?: boolean;
  faqs?: Array<Record<string, unknown>>;
  docs?: Array<Record<string, unknown>>;
  vision_note?: string;
  summary?: string;
  error?: string;
  citations: CitationItem[];
}

export function inferSystemTag(query: string, rawMessage: string, visionSystem?: string): string | undefined {
  if (visionSystem && visionSystem !== "未知") return visionSystem;
  const combined = `${query} ${rawMessage}`;
  if (combined.includes("北森") || combined.includes("考勤")) return "北森";
  if (combined.includes("12306") || combined.includes("火车票") || combined.includes("高铁票")) return "12306";
  if (combined.includes("费控") || combined.includes("标题")) return "费控";
  return undefined;
}

const SPECIFIC_SYSTEM_TAGS = new Set(["费控", "北森", "12306"]);

/** 纯业务执行：L2 权威纠错库优先覆盖 L3 制度文档库。 */
export async function executePolicySearch(
  input: PolicySearchInput,
  ctx: TurnContext,
): Promise<PolicySearchOutput> {
  ctx.intents.add("policy_qa");
  ctx.emitStatus("正在检索企业权威纠错库与商旅制度...");

  const query = (input.query || ctx.rawMessage).trim();
  const rawMessage = (ctx.rawMessage || "").trim();
  const rawTag =
    input.system_tag && input.system_tag !== "null" && input.system_tag !== "通用"
      ? input.system_tag.trim()
      : undefined;
  const systemTag = rawTag ?? inferSystemTag(query, rawMessage, ctx.visionResult.system);

  try {
    let res = await hesiClient.searchKnowledge(query, systemTag);
    let topFaqScoreInit = res.faqs?.[0] ? Number(res.faqs[0].score ?? 0) : 0;

    // 若 LLM 改写 query 后未高分命中 L2 FAQ，且原始输入与改写不同，再用原始输入补充检索择优
    if (topFaqScoreInit < 0.68 && rawMessage && rawMessage !== query) {
      const rawRes = await hesiClient.searchKnowledge(rawMessage, systemTag);
      const rawFaqScore = rawRes.faqs?.[0] ? Number(rawRes.faqs[0].score ?? 0) : 0;
      const rawDocScore = rawRes.docs?.[0] ? Number(rawRes.docs[0].score ?? 0) : 0;
      const curDocScore = res.docs?.[0] ? Number(res.docs[0].score ?? 0) : 0;
      if (rawFaqScore > topFaqScoreInit || (rawFaqScore === topFaqScoreInit && rawDocScore > curDocScore)) {
        res = rawRes;
      }
    }

    const faqs = res.faqs ?? [];
    const docs = res.docs ?? [];

    const topFaq = faqs[0];
    const topDoc = docs[0];
    const topFaqScore = topFaq ? Number(topFaq.score ?? 0) : 0;
    const topDocScore = topDoc ? Number(topDoc.score ?? 0) : 0;

    // 仅当 L2 权威纠错显著命中时才标记 authoritative_override
    const authoritativeOverride = Boolean(
      topFaq && topFaqScore >= 0.68 && topFaqScore >= topDocScore - 0.05,
    );

    const selectedFaqs = authoritativeOverride
      ? faqs.slice(0, 2).filter((f) => Number(f.score ?? 0) >= Math.max(0.45, topFaqScore - 0.25))
      : faqs.slice(0, 2).filter((f) => Number(f.score ?? 0) >= 0.35);

    const effectiveTag = systemTag ?? (topFaq?.systemTag && SPECIFIC_SYSTEM_TAGS.has(topFaq.systemTag) ? topFaq.systemTag : undefined);
    const selectedDocs = authoritativeOverride
      ? docs.slice(0, 2).filter((d) => {
          if (Number(d.score ?? 0) < 0.42) return false;
          // 当 L2 权威纠错已明确命中特定系统（如费控），过滤其他特定系统的交叉噪声文档（如北森）
          if (effectiveTag && SPECIFIC_SYSTEM_TAGS.has(effectiveTag) && d.systemTag && SPECIFIC_SYSTEM_TAGS.has(d.systemTag) && d.systemTag !== effectiveTag) {
            return false;
          }
          return true;
        })
      : docs.slice(0, 3);

    const citations: CitationItem[] = [
      ...selectedFaqs.map((item) => ({
        id: item.id,
        source: "L2_FAQ" as const,
        title: item.title,
        system_tag: item.systemTag || "通用",
        source_url: item.sourceUrl ?? null,
        score: Number(item.score ?? 0),
      })),
      ...selectedDocs.map((item) => ({
        id: item.id,
        source: "L3_DOC" as const,
        title: item.title,
        system_tag: item.systemTag || "通用",
        source_url: item.sourceUrl ?? null,
        score: Number(item.score ?? 0),
      })),
    ];

    ctx.addCitations(citations);

    return {
      found: selectedFaqs.length > 0 || selectedDocs.length > 0,
      authoritative_override: authoritativeOverride,
      faqs: selectedFaqs,
      docs: selectedDocs,
      vision_note: ctx.visionResult.has_image ? ctx.visionResult.summary : "",
      citations,
    };
  } catch (err) {
    return {
      found: false,
      error: err instanceof Error ? err.message : String(err),
      summary: "知识库服务连接异常，暂无法检索内部规范。",
      citations: [],
    };
  }
}

const PolicyToolParams = obj({
  query: str({ description: "检索问句：无指代歧义时请尽量保留用户原话完整问句，有“那儿/它”等指代时再补全上下文" }),
  system_tag: opt(
    oneOf(["费控", "北森", "12306", "通用"], {
      description: "问题所属企业系统标签（费控/北森/12306/通用）",
    }),
  ),
});

export function createPolicyTool(ctx: TurnContext): AgentTool<typeof PolicyToolParams, { citations: CitationItem[] }> {
  return {
    name: "search_enterprise_policy",
    label: "企业制度与权威纠错检索",
    description:
      "检索企业内部 L2 权威纠错库（FAQ）与 L3 费控/商旅/北森/12306 制度文档。用于回答报销规范、审批流程、发票抬头税号、系统报错（如标题不可为空、北森考勤未同步、火车票能否企业支付）、境外签证报销口径等问题。纯查天气/差标/酒店/车次/打车时不要调用此工具。",
    parameters: PolicyToolParams,
    execute: async (_toolCallId, params) => {
      const result = await executePolicySearch(
        { query: params.query, system_tag: params.system_tag },
        ctx,
      );
      const { citations, ...evidenceForLlm } = result;
      return {
        content: [{ type: "text", text: JSON.stringify(evidenceForLlm) }],
        details: { citations },
      };
    },
  };
}
