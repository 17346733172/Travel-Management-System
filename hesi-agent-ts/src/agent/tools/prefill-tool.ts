import type { AgentTool } from "@earendil-works/pi-agent-core";
import { bool, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import {
  fixCrossYearIfNeeded,
  parseIsoDate,
  resolveTodayIso,
} from "../../domain/date-window.js";
import { enrichPrefillWithTrip } from "../../domain/prefill-enricher.js";
import type { CardItem, PrefillPayload, PrefillResult } from "../../types/contracts.js";
import type { TurnContext } from "../turn-context.js";

export const TEMPLATE_META: Record<string, { category: "PERSONAL" | "DEPARTMENT"; label: string }> = {
  TRAVEL_EXPENSE: { category: "PERSONAL", label: "差旅报销单" },
  TRAVEL_REQUEST: { category: "PERSONAL", label: "差旅申请单" },
  PERSONAL_LOAN: { category: "PERSONAL", label: "个人借款单" },
  DAILY_EXPENSE: { category: "PERSONAL", label: "日常报销单" },
  PETTY_CASH: { category: "DEPARTMENT", label: "备用金申请" },
  TEAM_BUILDING_EXPENSE: { category: "DEPARTMENT", label: "团建报销" },
  TEAM_BUILDING_REQUEST: { category: "DEPARTMENT", label: "团建申请" },
};

export interface PrefillFormInput {
  template_type?: string;
  city?: string;
  start_date?: string;
  end_date?: string;
  amount?: string;
  reason?: string;
  is_round_trip?: boolean | null;
}

function normalizeAmount(raw?: string): string {
  const s = (raw ?? "").trim().replace(/[¥￥,元\s]/g, "");
  if (!s) return "";
  const num = Number(s);
  if (!Number.isFinite(num) || num <= 0) return "";
  return num.toFixed(2);
}

/** 纯业务执行：生成预填单据草稿并在未手填金额时自动等待并协同行程预算。 */
export async function executePrefillForm(
  input: PrefillFormInput,
  ctx: TurnContext,
): Promise<PrefillResult> {
  ctx.intents.add("prefill_form");
  ctx.emitStatus("正在提取单据预填字段...");

  const userCtx = ctx.userContext;
  const tpl =
    input.template_type && input.template_type in TEMPLATE_META
      ? input.template_type
      : "TRAVEL_REQUEST";
  const meta = TEMPLATE_META[tpl];

  const todayIso = resolveTodayIso(userCtx.current_time);
  const rawStart = parseIsoDate(
    fixCrossYearIfNeeded(input.start_date ?? "", ctx.rawMessage, todayIso),
  );
  const startDate = rawStart ?? todayIso;

  const rawEnd = parseIsoDate(
    fixCrossYearIfNeeded(input.end_date || startDate, ctx.rawMessage, todayIso),
  );
  let endDate = rawEnd ?? startDate;
  if (endDate < startDate) {
    endDate = startDate;
  }

  const city = (input.city ?? "").trim().replace(/市$/, "");
  const reason = (input.reason ?? "").trim() || ctx.rawMessage.trim();
  const titleParts = [userCtx.name || "员工", meta.label];
  if (city) {
    titleParts.push(city);
  }
  titleParts.push(startDate);
  const generatedTitle = titleParts.join(" - ");

  const explicitAmount = normalizeAmount(input.amount);
  const payload: PrefillPayload = {
    templateType: tpl,
    category: meta.category,
    label: meta.label,
    title: generatedTitle,
    amount: explicitAmount,
    city,
    startDate,
    endDate,
    reason,
  };

  let result: PrefillResult = {
    prefill: payload,
    card: {
      card_type: "prefill_document",
      title: `已为您生成【${meta.label}】预填草稿`,
      data: payload,
    },
  };

  // 若未显式手填金额，等待同轮并行中的行程规划完成，再执行预算协同回填
  if (!explicitAmount) {
    await ctx.waitForPendingTrip();
    if (ctx.lastTripResult) {
      const roundTripHint = input.is_round_trip ?? ctx.lastTripIsRoundTrip ?? null;
      result = enrichPrefillWithTrip(result, ctx.lastTripResult, roundTripHint);
    }
  }

  if (result.card) {
    ctx.addCard(result.card);
  }
  return result;
}

const TemplateTypeSchema = oneOf([
  "TRAVEL_REQUEST",
  "TRAVEL_EXPENSE",
  "PERSONAL_LOAN",
  "DAILY_EXPENSE",
  "PETTY_CASH",
  "TEAM_BUILDING_EXPENSE",
  "TEAM_BUILDING_REQUEST",
]);

const PrefillToolParams = obj({
  template_type: TemplateTypeSchema,
  city: opt(str({ description: "出差/费用发生城市名称，不含'市'字" })),
  start_date: opt(str({ description: "开始日期 YYYY-MM-DD（如昨天报销需填昨天日期）" })),
  end_date: opt(str({ description: "结束日期 YYYY-MM-DD（当天往返或单日与 start_date 一致）" })),
  amount: opt(
    str({
      description:
        "仅当用户明确给出了预算或报销金额时填写纯数字（如 262.00）；若用户未提及金额必须留空，以便系统按行程自动汇总参考预算",
    }),
  ),
  reason: opt(str({ description: "出差或报销事由简述" })),
  is_round_trip: opt(bool({ description: "是否往返（与行程一致）" })),
});

export function createPrefillTool(
  ctx: TurnContext,
): AgentTool<typeof PrefillToolParams, { card: CardItem | null }> {
  return {
    name: "prepare_document_prefill",
    label: "智能预填费控单据草稿",
    description:
      "生成差旅申请单、差旅报销单、日常报销单、个人借款单、备用金、团建申请/报销等预填单据草稿卡片。若同时规划行程且用户未指定金额，会自动等待行程结果并汇总住宿、餐补、高铁与接驳预算明细。仅当用户明确要求填单/起草/生成/新建申请单或报销单时调用。",
    parameters: PrefillToolParams,
    execute: async (_toolCallId, params) => {
      const result = await executePrefillForm(
        {
          template_type: params.template_type,
          city: params.city,
          start_date: params.start_date,
          end_date: params.end_date,
          amount: params.amount,
          reason: params.reason,
          is_round_trip: params.is_round_trip ?? null,
        },
        ctx,
      );
      return {
        content: [{ type: "text", text: JSON.stringify(result.prefill ?? {}) }],
        details: { card: result.card ?? null },
      };
    },
  };
}
