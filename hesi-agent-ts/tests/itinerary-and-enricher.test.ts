import { describe, expect, it } from "vitest";
import {
  evaluateDateWindow,
  extractDateRange,
  fixCrossYearIfNeeded,
} from "../src/domain/date-window.js";
import {
  buildRecommendedItinerary,
  determineViewMode,
  selectRecommendedTrains,
} from "../src/domain/itinerary-planner.js";
import { enrichPrefillWithTrip } from "../src/domain/prefill-enricher.js";
import type { PrefillResult, TrainItem, TrainQueryResult, TripQueryResult } from "../src/types/contracts.js";

function makeTrain(overrides: Partial<TrainItem>): TrainItem {
  return {
    train_no: "G100",
    from_station: "上海虹桥",
    to_station: "武汉",
    depart_time: "08:00",
    arrive_time: "12:00",
    duration: "04:00",
    duration_min: 240,
    second_class: "有",
    first_class: "有",
    business_class: "有",
    second_price: "426",
    first_price: "680",
    business_price: "1300",
    has_second_ticket: true,
    is_overnight: false,
    ...overrides,
  };
}

describe("日期窗口与跨年解析", () => {
  it("正确拦截过去日期与超出 15 天窗口的日期", () => {
    const past = evaluateDateWindow("2026-12-01", 14, "2026-12-06");
    expect(past.status).toBe("past_date");

    const futureOut = evaluateDateWindow("2027-01-10", 14, "2026-12-06");
    expect(futureOut.status).toBe("out_of_range");

    const valid = evaluateDateWindow("2026-12-07", 14, "2026-12-06");
    expect(valid.status).toBe("in_window");
  });

  it("12 月询问 1 月 5 日出差时自动解析为次年 2027-01-05", () => {
    const [start, end] = extractDateRange("1月5日去北京出差2天，帮我规划下行程", "2026-12-06", 2);
    expect(start).toBe("2027-01-05");
    expect(end).toBe("2027-01-06");
    expect(fixCrossYearIfNeeded("2026-01-05", "1月5日去北京出差2天", "2026-12-06")).toBe("2027-01-05");
  });

  it("周日推算下周一与昨天历史日期", () => {
    const [monStart, monEnd] = extractDateRange("下周一去武汉出差3天", "2026-12-06", 2);
    expect(monStart).toBe("2026-12-07");
    expect(monEnd).toBe("2026-12-09");

    const [yStart, yEnd] = extractDateRange("昨天打车报销262元", "2026-12-06", 1);
    expect(yStart).toBe("2026-12-05");
    expect(yEnd).toBe("2026-12-05");
  });
});

describe("行程模式判定与多到达站择优", () => {
  it("单项查询走 lookup，多要素协同走 itinerary", () => {
    expect(determineViewMode(["weather"])).toBe("lookup");
    expect(determineViewMode(["train"])).toBe("lookup");
    expect(determineViewMode(["standard", "hotel"])).toBe("lookup");
    expect(determineViewMode(["train", "weather"])).toBe("itinerary");
    expect(determineViewMode(["weather", "standard", "hotel", "train", "transit"])).toBe("itinerary");
  });

  it("结合到达站市内接驳耗时完成门到门择优", () => {
    const trainRes: TrainQueryResult = {
      status: "ok",
      items: [
        makeTrain({
          train_no: "G101",
          to_station: "汉口",
          duration: "03:40",
          duration_min: 220,
          depart_time: "08:00",
        }),
        makeTrain({
          train_no: "G102",
          to_station: "武汉",
          duration: "03:50",
          duration_min: 230,
          depart_time: "08:10",
        }),
      ],
    };

    // 武汉站接驳仅 12 分钟，汉口站接驳需 65 分钟 -> 门到门总耗时武汉站更优
    const leg = selectRecommendedTrains(trainRes, "上海", "武汉", "二等座", {
      汉口站: 65,
      武汉站: 12,
    });
    expect(leg?.primary?.train_no).toBe("G102");
    expect(leg?.reason_tags).toContain("门到门最快");
  });
});

describe("预填单据与行程预算自动回填协同", () => {
  const basePrefill = (startDate: string, endDate: string): PrefillResult => ({
    prefill: {
      templateType: "TRAVEL_REQUEST",
      category: "PERSONAL",
      label: "差旅申请单",
      title: `张三 - 差旅申请单 - 武汉 - ${startDate}`,
      amount: "",
      city: "武汉",
      startDate,
      endDate,
      reason: "客户调研",
    },
    card: {
      card_type: "prefill_document",
      title: "已为您生成【差旅申请单】预填草稿",
      data: {
        templateType: "TRAVEL_REQUEST",
        amount: "",
        startDate,
        endDate,
      },
    },
  });

  it("当天往返 0 晚不计住宿费且 amountBreakdown 不含住宿", () => {
    const trip: TripQueryResult = {
      missing_city: false,
      view_mode: "itinerary",
      trip_needs: ["weather", "standard", "hotel", "train", "transit"],
      standard: {
        found: true,
        standard: {
          rankLabel: "员工",
          cityTier: "二线及其他城市",
          trainSeat: "二等座",
          flightClass: "经济舱",
          hotelLimit: "380",
          mealAllowance: "100",
        },
      },
      train: { status: "ok", items: [makeTrain({ second_price: "87" })] },
      return_train: { status: "ok", items: [makeTrain({ second_price: "86" })] },
      local_transit: { status: "ok", taxi_cost: "32" },
    };

    const enriched = enrichPrefillWithTrip(basePrefill("2026-12-08", "2026-12-08"), trip, true);
    expect(enriched.prefill?.amount).toBe("337.00");
    expect(enriched.prefill?.amountBreakdown).not.toContain("住宿");
    expect(enriched.prefill?.amountBreakdown).toContain("餐补¥100×1天");
    expect(enriched.prefill?.amountBreakdown).toContain("往返高铁¥173");
    expect(enriched.card?.data.amount).toBe("337.00");
  });

  it("跨天 3 天 2 晚自动汇总住宿、餐补、往返高铁与接驳打车", () => {
    const hotel = {
      id: "h1",
      area: "光谷",
      hotelName: "汉庭酒店",
      roomType: "大床房",
      corpPrice: "298",
      breakfastIncluded: true,
      distanceNote: "2.5km",
      bookingChannel: "企业直结",
    };
    const outboundLeg = selectRecommendedTrains(
      { status: "ok", items: [makeTrain({ second_price: "360" })] },
      "上海",
      "武汉",
    );
    const returnLeg = selectRecommendedTrains(
      { status: "ok", items: [makeTrain({ second_price: "360" })] },
      "武汉",
      "上海",
    );
    const rec = buildRecommendedItinerary({
      outbound: outboundLeg,
      returnTrip: returnLeg,
      localTransit: { status: "ok", taxi_cost: "50" },
      stdRes: {
        found: true,
        standard: {
          rankLabel: "员工",
          cityTier: "二线及其他城市",
          trainSeat: "二等座",
          flightClass: "经济舱",
          hotelLimit: "380",
          mealAllowance: "100",
        },
      },
      hotelItems: [hotel],
      weatherRes: null,
      needs: new Set(["standard", "hotel", "train", "transit"]),
    });

    const trip: TripQueryResult = {
      missing_city: false,
      view_mode: "itinerary",
      trip_needs: ["standard", "hotel", "train", "transit"],
      standard: {
        found: true,
        standard: {
          rankLabel: "员工",
          cityTier: "二线及其他城市",
          trainSeat: "二等座",
          flightClass: "经济舱",
          hotelLimit: "380",
          mealAllowance: "100",
        },
      },
      hotels: { city: "武汉", count: 1, items: [hotel] },
      train: { status: "ok", items: [makeTrain({ second_price: "360" })] },
      return_train: { status: "ok", items: [makeTrain({ second_price: "360" })] },
      local_transit: { status: "ok", taxi_cost: "50" },
      recommended_itinerary: rec,
    };

    const enriched = enrichPrefillWithTrip(basePrefill("2026-12-07", "2026-12-09"), trip, null);
    // 298*2 + 100*3 + 360*2 + 50*2 = 596 + 300 + 720 + 100 = 1716.00
    expect(enriched.prefill?.amount).toBe("1716.00");
    expect(enriched.prefill?.amountBreakdown).toContain("住宿¥298×2晚");
    expect(enriched.prefill?.amountBreakdown).toContain("餐补¥100×3天");
  });
});
