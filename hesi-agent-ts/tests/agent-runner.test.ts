import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAgentChat } from "../src/agent/runner.js";
import { hesiClient } from "../src/clients/hesi-client.js";
import { resetConfigCache } from "../src/config.js";
import type { AgentChatRequest } from "../src/types/contracts.js";

function makeReq(message: string): AgentChatRequest {
  return {
    conversation_id: "conv-test-1",
    message,
    images: [],
    history: [],
    user_context: {
      user_id: "u-1",
      username: "liujinyong",
      name: "刘金镛",
      department: "土溪",
      title: "项目经理",
      role: "EMPLOYEE",
      base_city: "上海",
      current_time: "2026-12-06 10:00:00",
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  resetConfigCache();
});

describe("Pi SDK Agent Runner 与 SSE 映射", () => {
  it("寒暄不触发任何工具调用并推导 intents 为 ['chitchat']", async () => {
    const faux = fauxProvider();
    const models = createModels();
    models.setProvider(faux.provider);

    faux.setResponses([
      fauxAssistantMessage(fauxText("您好，我是精智商旅管家，可帮您查差标、查天气、查车次并预填单据。"), {
        stopReason: "stop",
      }),
    ]);

    const events: Array<{ event: string; data: any }> = [];
    await runAgentChat(
      makeReq("你好，你是谁？"),
      (event, data) => events.push({ event, data }),
      {
        overrideLlm: {
          model: faux.getModel(),
          streamFn: models.streamSimple.bind(models),
        },
      },
    );

    const tokenText = events
      .filter((e) => e.event === "token")
      .map((e) => e.data.delta)
      .join("");
    const done = events.find((e) => e.event === "done")?.data;

    expect(tokenText).toContain("精智商旅管家");
    expect(events.filter((e) => e.event === "card")).toHaveLength(0);
    expect(done?.used_llm).toBe(true);
    expect(done?.intents).toEqual(["chitchat"]);
  });

  it("工具调用成功执行并把 details 卡片通过 SSE 发出", async () => {
    vi.spyOn(hesiClient, "getFinanceSummary").mockResolvedValue({
      period: "2026-12",
      user: { name: "刘金镛", department: "土溪", title: "项目经理" },
      budgets: [
        {
          scopeType: "PERSONAL",
          scopeLabel: "个人月度预算",
          scopeName: "刘金镛",
          totalAmount: "10000.00",
          usedAmount: "1820.00",
          frozenAmount: "860.00",
          remainingAmount: "7320.00",
        },
      ],
      unusedInvoices: { count: 1, totalAmount: "128.50", items: [] },
      pendingDocuments: [],
    });

    const faux = fauxProvider();
    const models = createModels();
    models.setProvider(faux.provider);

    faux.setResponses([
      fauxAssistantMessage(fauxToolCall("query_personal_finance", {}), {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage(fauxText("个人月度预算剩余 7,320.00 元，未报销发票 128.50 元。"), {
        stopReason: "stop",
      }),
    ]);

    const events: Array<{ event: string; data: any }> = [];
    await runAgentChat(
      makeReq("查一下我这个月还剩多少预算"),
      (event, data) => events.push({ event, data }),
      {
        overrideLlm: {
          model: faux.getModel(),
          streamFn: models.streamSimple.bind(models),
        },
      },
    );

    const cards = events.filter((e) => e.event === "card").map((e) => e.data);
    const done = events.find((e) => e.event === "done")?.data;

    expect(cards).toHaveLength(1);
    expect(cards[0].card_type).toBe("finance_summary");
    expect(done?.intents).toEqual(["finance_query"]);
    expect(done?.full_text).toContain("7,320.00");
  });

  it("无 LLM Key 时走离线确定性降级引擎（used_llm=false）", async () => {
    vi.spyOn(hesiClient, "searchKnowledge").mockResolvedValue({
      faqs: [
        {
          id: "faq-train-ticket-pay",
          source: "L2_FAQ",
          title: "火车票无需支付宝企业支付",
          content: "无需开通支付宝企业支付，请在12306个人购票后凭电子发票报销。",
          systemTag: "12306",
          priority: 150,
          sourceUrl: null,
          score: 0.95,
        },
      ],
      docs: [],
    });

    const events: Array<{ event: string; data: any }> = [];
    await runAgentChat(
      makeReq("买高铁票需要提前开通支付宝企业支付吗？"),
      (event, data) => events.push({ event, data }),
      {
        overrideLlm: {
          model: fauxProvider().getModel(),
          streamFn: (() => {
            throw new Error("should not call");
          }) as any,
          forceFallback: true,
        },
      },
    );

    const done = events.find((e) => e.event === "done")?.data;
    const citation = events.find((e) => e.event === "citation")?.data;

    expect(done?.used_llm).toBe(false);
    expect(done?.intents).toEqual(["policy_qa"]);
    expect(done?.full_text).toContain("12306");
    expect(citation?.items?.[0]?.id).toBe("faq-train-ticket-pay");
  });
});
