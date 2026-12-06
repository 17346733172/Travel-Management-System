import type { AgentTool } from "@earendil-works/pi-agent-core";
import { obj } from "@earendil-works/pi-schema";
import { hesiClient } from "../../clients/hesi-client.js";
import type { CardItem, FinanceSummaryData } from "../../types/contracts.js";
import type { TurnContext } from "../turn-context.js";

export interface FinanceQueryResult {
  summary?: FinanceSummaryData;
  card?: CardItem;
  error?: string;
}

/** 纯业务执行：查询用户实时预算余量、未报销发票夹与在途审批单据。 */
export async function executeFinanceQuery(ctx: TurnContext): Promise<FinanceQueryResult> {
  ctx.intents.add("finance_query");
  ctx.emitStatus("正在查询您的实时预算余量与未报销发票...");

  const userCtx = ctx.userContext;
  try {
    const summary = await hesiClient.getFinanceSummary(userCtx.user_id);
    const card: CardItem = {
      card_type: "finance_summary",
      title: `${userCtx.name || summary.user?.name || "员工"} · 个人预算与票夹概览（${summary.period ?? ""}）`,
      data: summary,
    };
    ctx.addCard(card);
    return { summary, card };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

const FinanceToolParams = obj({});

export function createFinanceTool(
  ctx: TurnContext,
): AgentTool<typeof FinanceToolParams, { card: CardItem | null }> {
  return {
    name: "query_personal_finance",
    label: "个人与部门预算/票夹/在途单据查询",
    description:
      "查询当前登录用户的个人及所属部门当期月度预算（总额/已用/冻结/剩余）、我的票夹中未报销发票列表及总金额、在途待审批/待支付单据。",
    parameters: FinanceToolParams,
    execute: async () => {
      const result = await executeFinanceQuery(ctx);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result.summary ?? { error: result.error ?? "财务数据查询失败" }),
          },
        ],
        details: { card: result.card ?? null },
      };
    },
  };
}
