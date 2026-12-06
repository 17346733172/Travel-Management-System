import { afterEach, describe, expect, it, vi } from "vitest";
import * as amapWeather from "../src/clients/amap-weather.js";
import { hesiClient } from "../src/clients/hesi-client.js";
import * as train12306 from "../src/clients/train-12306.js";
import { executePolicySearch } from "../src/agent/tools/policy-tool.js";
import { executePrefillForm } from "../src/agent/tools/prefill-tool.js";
import { executeTripQuery } from "../src/agent/tools/trip-tool.js";
import { TurnContext } from "../src/agent/turn-context.js";
import type { UserContext, VisionExtractResult } from "../src/types/contracts.js";

const BASE_USER: UserContext = {
  user_id: "u-1",
  username: "liujinyong",
  name: "刘金镛",
  department: "土溪",
  title: "项目经理",
  role: "EMPLOYEE",
  base_city: "上海",
  current_time: "2026-12-06 10:00:00",
};

const EMPTY_VISION: VisionExtractResult = {
  has_image: false,
  system: "未知",
  page_title: "",
  error_msg: "",
  readonly_fields: [],
  summary: "",
  vision_available: true,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("业务工具单元与并发协同", () => {
  it("纯查天气仅产出 weather 卡片且不查差标/酒店/车次", async () => {
    const weatherSpy = vi.spyOn(amapWeather, "queryAmapGeoAndWeather").mockResolvedValue({
      status: "ok",
      source: "高德气象实况预报",
      city: "深圳",
      casts: [
        { date: "2026-12-07", dayweather: "多云", nightweather: "晴", daytemp: "29", nighttemp: "23" },
      ],
    });
    const stdSpy = vi.spyOn(hesiClient, "getTravelStandard");
    const hotelSpy = vi.spyOn(hesiClient, "getCorpHotels");
    const trainSpy = vi.spyOn(train12306, "queryTrainTickets");

    const ctx = new TurnContext({
      userContext: BASE_USER,
      visionResult: EMPTY_VISION,
      rawMessage: "明天深圳天气怎么样",
    });

    const res = await executeTripQuery(
      { needs: ["weather"], dest_city: "深圳", start_date: "2026-12-07", end_date: "2026-12-07" },
      ctx,
    );

    expect(weatherSpy).toHaveBeenCalledOnce();
    expect(stdSpy).not.toHaveBeenCalled();
    expect(hotelSpy).not.toHaveBeenCalled();
    expect(trainSpy).not.toHaveBeenCalled();
    expect(res.card?.card_type).toBe("weather");
    expect(ctx.cards).toHaveLength(1);
  });

  it("境外差标未收录时不生成境内差标误导卡片", async () => {
    vi.spyOn(hesiClient, "getTravelStandard").mockResolvedValue({
      found: false,
      isOverseas: true,
      cityTier: "境外/港澳台",
      reason: "系统当前仅维护中国内地差旅标准",
    });

    const ctx = new TurnContext({
      userContext: BASE_USER,
      visionResult: EMPTY_VISION,
      rawMessage: "公司去日本东京出差的住宿差标是多少？",
    });

    const res = await executeTripQuery({ needs: ["standard"], dest_city: "东京" }, ctx);
    expect(res.card).toBeNull();
    expect(ctx.cards).toHaveLength(0);
  });

  it("同城高铁防呆返回 same_city 且不调 12306", async () => {
    const trainSpy = vi.spyOn(train12306, "queryTrainTickets");
    const ctx = new TurnContext({
      userContext: BASE_USER,
      visionResult: EMPTY_VISION,
      rawMessage: "明天去上海的高铁车次",
    });

    const res = await executeTripQuery(
      { needs: ["train"], dest_city: "上海", from_city: "上海", start_date: "2026-12-07" },
      ctx,
    );

    expect(trainSpy).not.toHaveBeenCalled();
    expect(res.train?.status).toBe("same_city");
    expect(res.card?.card_type).toBe("trip_plan");
  });

  it("L2 权威纠错显著命中时标记 authoritative_override 并过滤低分引用", async () => {
    vi.spyOn(hesiClient, "searchKnowledge").mockResolvedValue({
      faqs: [
        {
          id: "faq-hesi-title-bug",
          source: "L2_FAQ",
          title: "出差申请单标题不可为空",
          content: "先存为草稿再重进即可自动生成",
          systemTag: "费控",
          priority: 150,
          sourceUrl: null,
          score: 1.0,
        },
      ],
      docs: [
        {
          id: "doc-beisen-sync",
          source: "L3_DOC",
          title: "北森考勤同步",
          content: "无关内容",
          systemTag: "北森",
          priority: 50,
          sourceUrl: null,
          score: 0.25,
        },
      ],
    });

    const ctx = new TurnContext({
      userContext: BASE_USER,
      visionResult: EMPTY_VISION,
      rawMessage: "费控出差申请单标题不可为空怎么办",
    });
    const out = await executePolicySearch({ query: "出差申请单标题不可为空", system_tag: "费控" }, ctx);

    expect(out.authoritative_override).toBe(true);
    expect(out.citations.map((c) => c.id)).toEqual(["faq-hesi-title-bug"]);
  });

  it("并发执行 trip 与 prefill 时通过屏障零竞态完成预算回填", async () => {
    vi.spyOn(hesiClient, "getTravelStandard").mockResolvedValue({
      found: true,
      standard: {
        rankLabel: "员工",
        cityTier: "二线及其他城市",
        trainSeat: "二等座",
        flightClass: "经济舱",
        hotelLimit: "380",
        mealAllowance: "100",
      },
    });
    vi.spyOn(hesiClient, "getCorpHotels").mockResolvedValue({
      city: "武汉",
      count: 1,
      items: [
        {
          id: "h1",
          area: "光谷",
          hotelName: "汉庭酒店",
          roomType: "大床房",
          corpPrice: "298",
          breakfastIncluded: true,
          distanceNote: "2km",
          bookingChannel: "企业直结",
        },
      ],
    });
    vi.spyOn(amapWeather, "queryAmapGeoAndWeather").mockResolvedValue({
      status: "ok",
      city: "武汉",
      casts: [{ date: "2026-12-07", dayweather: "晴", nightweather: "晴", daytemp: "12", nighttemp: "4" }],
    });
    vi.spyOn(amapWeather, "queryAmapLocalTransit").mockResolvedValue({
      status: "ok",
      from_place: "武汉站",
      to_place: "光谷软件园",
      distance_km: 20,
      duration_min: 30,
      taxi_cost: "50",
    });
    vi.spyOn(train12306, "queryTrainTickets").mockImplementation(async (from, to, dt) => ({
      status: "ok",
      from_city: from,
      to_city: to,
      travel_date: dt,
      total_count: 1,
      items: [
        {
          train_no: from === "上海" ? "G452" : "G454",
          from_station: from === "上海" ? "上海虹桥" : "武汉",
          to_station: from === "上海" ? "武汉" : "上海虹桥",
          depart_time: "08:00",
          arrive_time: "11:40",
          duration: "03:40",
          duration_min: 220,
          second_class: "有",
          first_class: "有",
          business_class: "有",
          second_price: "360",
          first_price: "580",
          business_price: "1100",
          has_second_ticket: true,
          is_overnight: false,
        },
      ],
    }));

    const ctx = new TurnContext({
      userContext: BASE_USER,
      visionResult: EMPTY_VISION,
      rawMessage: "下周一去武汉光谷软件园出差3天，规划行程并预填申请单",
    });

    // 模拟 beforeToolCall 提前注册同步屏障，即使 prefill 先被调用也必须等待 trip 完成
    ctx.registerPendingTrip();

    const [prefillRes, tripRes] = await Promise.all([
      executePrefillForm(
        { template_type: "TRAVEL_REQUEST", city: "武汉", start_date: "2026-12-07", end_date: "2026-12-09" },
        ctx,
      ),
      executeTripQuery(
        {
          needs: ["weather", "standard", "hotel", "train", "transit"],
          dest_city: "武汉",
          from_city: "上海",
          dest_address: "光谷软件园",
          start_date: "2026-12-07",
          end_date: "2026-12-09",
        },
        ctx,
      ),
    ]);

    expect(tripRes.card?.card_type).toBe("trip_plan");
    expect(prefillRes.prefill?.amount).toBe("1716.00");
    expect(prefillRes.prefill?.amountBreakdown).toContain("住宿¥298×2晚");
    expect(prefillRes.prefill?.amountBreakdown).toContain("餐补¥100×3天");
  });
});
