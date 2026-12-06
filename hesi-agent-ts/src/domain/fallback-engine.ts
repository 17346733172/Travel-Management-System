import {
  executeFinanceQuery,
  type FinanceQueryResult,
} from "../agent/tools/finance-tool.js";
import {
  executePolicySearch,
  type PolicySearchOutput,
} from "../agent/tools/policy-tool.js";
import { executePrefillForm } from "../agent/tools/prefill-tool.js";
import { executeTripQuery } from "../agent/tools/trip-tool.js";
import { TurnContext } from "../agent/turn-context.js";
import type {
  AgentChatRequest,
  IntentType,
  PrefillResult,
  RouteDecision,
  SseEmitFn,
  TripNeedType,
  TripQueryResult,
  UserContext,
  VisionExtractResult,
} from "../types/contracts.js";
import { extractDateRange } from "./date-window.js";

const ALL_TRIP_NEEDS: TripNeedType[] = ["weather", "standard", "hotel", "train", "transit"];

const KNOWN_CITIES = [
  "上海", "北京", "武汉", "东莞", "深圳", "广州", "杭州", "成都",
  "苏州", "南京", "重庆", "西安", "天津", "合肥", "长沙", "郑州",
  "厦门", "青岛", "宁波", "佛山", "珠海", "大连", "沈阳", "济南",
  "福州", "无锡", "昆明", "贵阳", "南宁", "太原", "石家庄", "哈尔滨",
  "长春", "南昌", "海口", "常州", "温州", "泉州", "徐州", "烟台",
  "兰州", "乌鲁木齐", "呼和浩特", "银川", "西宁", "拉萨",
];

/** 无 LLM Key 时的确定性规则路由（1:1 迁移原 router.py）。 */
export function ruleBasedRoute(
  text: string,
  userCtx: UserContext,
  vision: VisionExtractResult,
): RouteDecision {
  const intents: IntentType[] = [];
  const lower = text.toLowerCase();

  // 1. 按需细分行程子能力
  let tripNeeds: TripNeedType[] = [];
  const needFullTrip = ["出差方案", "出行方案", "行程规划", "行程方案", "出差规划", "怎么去", "行程"].some(
    (k) => lower.includes(k),
  );
  if (needFullTrip) {
    tripNeeds = [...ALL_TRIP_NEEDS];
  } else {
    if (["天气", "下雨", "气温", "温度", "带伞", "冷不冷", "热不热"].some((k) => lower.includes(k))) {
      tripNeeds.push("weather");
    }
    if (
      ["差标", "住宿标准", "住宿上限", "餐补", "差旅标准", "舱位", "座位等级"].some((k) =>
        lower.includes(k),
      )
    ) {
      tripNeeds.push("standard");
    }
    if (
      ["协议酒店", "酒店", "住哪"].some((k) => lower.includes(k)) ||
      (lower.includes("住宿") && !["住宿标准", "住宿上限"].some((k) => lower.includes(k)))
    ) {
      if (!tripNeeds.includes("standard")) tripNeeds.push("standard");
      tripNeeds.push("hotel");
    }
    const isTrainPolicyOnly =
      ["报销", "开票", "电子客票", "企业支付"].some((k) => lower.includes(k)) &&
      !["去", "到", "查", "余票", "车次"].some((k) => lower.includes(k));
    if (
      !isTrainPolicyOnly &&
      ["高铁", "动车", "车次", "火车", "余票", "票价", "铁路"].some((k) => lower.includes(k))
    ) {
      tripNeeds.push("train");
    }
    if (
      ["接驳", "路线", "多远", "打车费"].some((k) => lower.includes(k)) ||
      (lower.includes("打车") && !lower.includes("报销"))
    ) {
      tripNeeds.push("transit");
    }
  }

  const hasTripKw = tripNeeds.length > 0;

  // 2. 制度/报错咨询
  const qaKeywords = [
    "怎么报销", "怎么填", "怎么申请", "怎么操作", "怎么办", "怎么同步", "怎么开", "怎么选",
    "如何报销", "如何申请", "如何填", "如何操作",
    "为什么", "啥情况", "报错", "不能填", "不可为空", "标题",
    "北森", "考勤", "支付宝", "企业支付", "火车票报销", "规范", "制度",
    "流程", "费控", "协议价", "可以报销", "需要审批", "什么意思",
  ];
  const isPureTrainQuery =
    tripNeeds.includes("train") &&
    !["报销", "制度", "规范", "报错", "怎么", "如何", "为什么", "企业支付"].some((k) =>
      lower.includes(k),
    );
  const hasQaKw =
    qaKeywords.some((k) => lower.includes(k)) ||
    (lower.includes("12306") && !isPureTrainQuery) ||
    vision.has_image;

  const explicitCreate = [
    "帮我填",
    "帮我生成",
    "帮我建",
    "我要发起",
    "发起一个",
    "新建一个",
    "生成出差",
  ].some((k) => lower.includes(k));
  const isTroubleshoot = ["怎么办", "啥情况", "为什么", "报错", "不可为空", "不能填"].some((k) =>
    lower.includes(k),
  );

  let hasPrefillKw =
    explicitCreate ||
    (!isTroubleshoot &&
      ["填单", "帮我填", "发起", "新建", "生成"].some((k) => lower.includes(k)) &&
      ["申请单", "报销单", "借款单", "备用金", "团建", "预算", "元"].some((k) =>
        lower.includes(k),
      ));

  if (!isTroubleshoot && /(?:去|前往).{1,8}(?:\d+\s*天|预算|\d+元)/.test(text)) {
    hasPrefillKw = true;
  }

  const hasFinanceKw =
    ["预算", "发票", "票夹", "报销进度", "待审批", "待支付", "我的单据"].some((k) =>
      lower.includes(k),
    ) && !["差旅报销单怎么", "发票规范", "开票要求"].some((k) => lower.includes(k));

  if (hasQaKw) intents.push("policy_qa");
  if (hasTripKw) intents.push("trip_plan");
  if (hasPrefillKw) intents.push("prefill_form");
  if (hasFinanceKw) intents.push("finance_query");

  if (intents.length === 0) {
    const isChitchat = [
      "你好", "您好", "hi", "hello", "在吗", "谢谢", "感谢", "多谢",
      "拜拜", "再见", "你是谁", "你能做什么", "有什么功能", "帮助",
    ].some((k) => lower.includes(k));
    intents.push(isChitchat ? "chitchat" : "policy_qa");
  }

  // 3. 提取出发地与目的地城市
  let explicitFrom = "";
  let destCity = "";
  const mFromTo = text.match(/从?([\u4e00-\u9fa5]{2,4})(?:出发)?(?:去|到|前往)([\u4e00-\u9fa5]{2,4})/);
  if (mFromTo) {
    const candFrom = mFromTo[1];
    const candTo = mFromTo[2];
    for (const c of KNOWN_CITIES) {
      if (candFrom.includes(c)) explicitFrom = c;
      if (candTo.includes(c)) destCity = c;
    }
  }

  const needTrain = tripNeeds.includes("train");
  const fromCity = explicitFrom || (needTrain ? userCtx.base_city || "上海" : "");

  if (!destCity) {
    for (const c of KNOWN_CITIES) {
      if (text.includes(c) && c !== fromCity) {
        destCity = c;
        break;
      }
    }
    if (!destCity) {
      for (const c of KNOWN_CITIES) {
        if (text.includes(c)) {
          destCity = c;
          break;
        }
      }
    }
  }

  let isRoundTrip: boolean | null = null;
  if (["当天往返", "往返", "来回"].some((k) => lower.includes(k))) {
    isRoundTrip = true;
  } else if (lower.includes("单程")) {
    isRoundTrip = false;
  }

  const tripNeedSubsetWeatherOrTrain =
    tripNeeds.length > 0 && tripNeeds.every((n) => n === "weather" || n === "train");
  const isSingleDayLookup =
    (tripNeedSubsetWeatherOrTrain && !lower.includes("出差")) ||
    ["昨天", "昨日", "前天"].some((k) => lower.includes(k)) ||
    (lower.includes("报销") && !/\d+\s*天/.test(text));
  const defaultDays = isSingleDayLookup ? 1 : 2;
  const [startDate, endDate] = extractDateRange(text, userCtx.current_time, defaultDays);

  let amount = "";
  const mAmt = text.match(/(?:预算|金额|大约|约|¥)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:元|块)/);
  if (mAmt) {
    const val = mAmt[1] ?? mAmt[2];
    if (val && !(val.startsWith("202") && val.length === 4)) {
      amount = Number(val).toFixed(2);
    }
  }

  let templateType = "TRAVEL_REQUEST";
  if (text.includes("差旅报销")) templateType = "TRAVEL_EXPENSE";
  else if (text.includes("日常报销") || text.includes("打车") || text.includes("餐饮")) {
    templateType = "DAILY_EXPENSE";
  } else if (text.includes("借款")) templateType = "PERSONAL_LOAN";
  else if (text.includes("备用金")) templateType = "PETTY_CASH";
  else if (text.includes("团建报销")) templateType = "TEAM_BUILDING_EXPENSE";
  else if (text.includes("团建")) templateType = "TEAM_BUILDING_REQUEST";

  let systemTag: string | null = null;
  if (vision.system && vision.system !== "未知") systemTag = vision.system;
  else if (text.includes("北森") || text.includes("考勤")) systemTag = "北森";
  else if (text.includes("12306") || text.includes("火车票")) systemTag = "12306";
  else if (text.includes("费控") || text.includes("标题")) systemTag = "费控";

  let reason = "";
  const mReason = text.match(/(?:去|到|前往)[^\s，,。]{2,8}([^\d，,。]{2,15})/);
  if (mReason) {
    const cand = mReason[1].replace(/^[的了去]+|[的了去]+$/g, "");
    if (cand && !["出差", "预算", "行程"].includes(cand)) {
      reason = cand;
    }
  }
  if (!reason && text.includes("调研")) reason = "客户现场调研";
  else if (!reason && text.includes("拜访")) reason = "客户拜访";
  else if (!reason && (text.includes("驻厂") || text.includes("工厂"))) reason = "工厂现场支持";

  let transitOrigin = "";
  let destAddress = "";
  if (tripNeeds.includes("transit")) {
    const mTransit = text.match(
      /从?([\u4e00-\u9fa5A-Za-z0-9]{2,18}?)(?:出发)?(?:到|去|前往)([\u4e00-\u9fa5A-Za-z0-9]{2,18}?)(?:打车|接驳|怎么|路线|多远|多久|多少钱|，|,|。|$)/,
    );
    if (mTransit) {
      const rawOri = mTransit[1].trim();
      const rawDst = mTransit[2].trim();
      if (rawOri && rawOri !== destCity) transitOrigin = rawOri;
      if (rawDst && rawDst !== destCity) destAddress = rawDst;
    }
  }

  if (!destAddress && destCity) {
    const escaped = destCity.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const mAddr = text.match(new RegExp(`(${escaped}[^\\s，,。出差]{1,10})`));
    if (mAddr) {
      const candAddr = mAddr[1];
      if (
        candAddr !== destCity &&
        !["出差", "协议", "差标", "的", "天气"].some((x) => candAddr.includes(x))
      ) {
        destAddress = candAddr;
      }
    }
  }

  return {
    intents,
    trip_needs: intents.includes("trip_plan") ? tripNeeds : [],
    rewritten_query: text,
    system_tag: systemTag,
    from_city: fromCity,
    dest_city: destCity,
    transit_origin: transitOrigin,
    dest_address: destAddress,
    start_date: startDate,
    end_date: endDate,
    is_round_trip: isRoundTrip,
    reason,
    amount,
    template_type: templateType,
  };
}

/** 无 LLM Key 时的确定性正文合成（1:1 迁移原 synthesizer.py）。 */
export function deterministicSynthesize(params: {
  route: RouteDecision;
  vision: VisionExtractResult;
  qa?: PolicySearchOutput | null;
  trip?: TripQueryResult | null;
  prefill?: PrefillResult | null;
  finance?: FinanceQueryResult | null;
}): string {
  const { route, vision, qa, trip, prefill, finance } = params;
  if (route.intents.length === 1 && route.intents[0] === "chitchat") {
    return (
      "您好！我是精智商旅助手。您可以让我帮您：\n" +
      "• 查询目的地天气、个人职级差标、协议酒店或 12306 实时高铁车次；\n" +
      "• 解答费控报销、北森考勤与制度报错（支持上传截图）；\n" +
      "• 一句话智能生成出差/报销预填单据，或查询个人预算与票夹。"
    );
  }

  const parts: string[] = [];
  if (vision.has_image && !vision.vision_available) {
    parts.push("• 截图提示：尚未配置视觉模型 Key（VLM_API_KEY / LLM_API_KEY），暂仅基于文字为您检索。");
  }

  if (qa) {
    if (qa.authoritative_override && qa.faqs && qa.faqs.length > 0) {
      const top = qa.faqs[0];
      const ans = String(top.answer ?? top.content ?? "");
      parts.push(`**${String(top.title ?? "")}**\n${ans}`);
    } else if (qa.found) {
      if (qa.faqs && qa.faqs.length > 0) {
        const top = qa.faqs[0];
        parts.push(`• 权威解答：${String(top.answer ?? top.content ?? "")}`);
      } else if (qa.docs && qa.docs.length > 0) {
        const topDoc = qa.docs[0];
        parts.push(`• 制度依据（${String(topDoc.title ?? "")}）：${String(topDoc.content ?? "")}`);
      }
    } else {
      parts.push("• 当前知识库暂未收录该问题，建议联系行政或财务同事进一步确认。");
    }
  }

  if (trip) {
    if (trip.missing_city) {
      parts.push(trip.message ?? "请补充出差目的地城市。");
    } else {
      const needs = new Set<TripNeedType>(
        trip.trip_needs.length > 0 ? trip.trip_needs : ALL_TRIP_NEEDS,
      );
      const destCity = trip.dest_city ?? "";
      const fromCity = trip.from_city ?? "";
      const weather = trip.weather;

      if (needs.size === 1 && needs.has("weather")) {
        if (weather?.status === "ok" && weather.casts && weather.casts.length > 0) {
          const wLines = [`**${destCity} 天气预报**`];
          for (const c of weather.casts.slice(0, 3)) {
            const rainHint = c.dayweather.includes("雨") ? "（建议带伞）" : "";
            wLines.push(
              `• ${c.date}：白天${c.dayweather}，夜间${c.nightweather}，气温 ${c.nighttemp}~${c.daytemp}℃${rainHint}。`,
            );
          }
          parts.push(wLines.join("\n"));
        } else {
          parts.push(`• ${destCity}天气说明：${weather?.reason ?? "未获取实时天气"}`);
        }
      } else if (trip.view_mode === "itinerary" && trip.recommended_itinerary) {
        const rec = trip.recommended_itinerary;
        const stdInfo = trip.standard?.standard;
        const outbound = rec.outbound;
        const returnTrip = rec.return_trip;
        const transit = rec.local_transit;
        const accom = rec.accommodation;
        const recWeather = rec.weather;

        const header =
          needs.has("train") && fromCity && outbound?.status !== "same_city"
            ? `**${fromCity} → ${destCity} 推荐行程**`
            : `**${destCity} 推荐行程**`;
        const lines = [header];

        const formatLegLine = (
          label: string,
          leg: NonNullable<typeof outbound>,
        ): string => {
          if (leg.status === "same_city") {
            return `• ${label}：同城无需跨城车次。`;
          }
          const primary = leg.primary;
          if (leg.status === "ok" && primary) {
            const priceTxt = primary.second_price
              ? `¥${primary.second_price}`
              : "以12306为准";
            const tags = leg.reason_tags ?? [];
            const tagTxt = tags.length > 0 ? `（${tags.join(" · ")}）` : "";
            const alts = leg.alternatives ?? [];
            const altTxt = alts.length > 0 ? `；另有 ${alts.length} 趟备选可在下方卡片展开` : "";
            return (
              `• ${label}推荐：${primary.train_no}` +
              `（${primary.from_station} ${primary.depart_time} → ${primary.to_station} ${primary.arrive_time}，` +
              `历时 ${primary.duration}，二等座 ${primary.second_class || "--"} / ${priceTxt}）` +
              `${tagTxt}${altTxt}。`
            );
          }
          return `• ${label}安排：${leg.note || "暂未获取到实时车次，请在 12306 核对"}。`;
        };

        if (needs.has("train") && outbound) lines.push(formatLegLine("去程", outbound));
        if (needs.has("transit") && transit?.status === "ok") {
          const taxiTxt = transit.taxi_cost ? `，打车约 ¥${transit.taxi_cost}` : "";
          lines.push(
            `• 市内接驳：${transit.from_place} → ${transit.to_place} 约 ${transit.distance_km}km，驾车约 ${transit.duration_min} 分钟${taxiTxt}。`,
          );
        }
        if (stdInfo) {
          lines.push(
            `• 差标基准（${stdInfo.cityTier}）：${stdInfo.trainSeat} / ${stdInfo.flightClass}，住宿上限 ¥${stdInfo.hotelLimit}/晚，餐补 ¥${stdInfo.mealAllowance}/天。`,
          );
        } else if ((needs.has("standard") || needs.has("hotel")) && trip.standard?.reason) {
          lines.push(`• 差标提示：${trip.standard.reason}`);
        }
        if (accom) {
          if (accom.recommended) {
            const h = accom.recommended;
            lines.push(
              `• 推荐住宿：${h.hotelName}（¥${h.corpPrice}/晚，${h.distanceNote ?? ""}，合规）。`,
            );
          } else if (accom.note) {
            lines.push(`• 推荐住宿：${accom.note}`);
          }
        }
        if (returnTrip) lines.push(formatLegLine("返程", returnTrip));
        if (needs.has("weather")) {
          if (recWeather?.status === "ok" && recWeather.casts && recWeather.casts.length > 0) {
            const c0 = recWeather.casts[0];
            lines.push(
              `• 天气实况：${c0.date} 白天${c0.dayweather} ${c0.daytemp}℃，夜间${c0.nightweather} ${c0.nighttemp}℃。`,
            );
          } else if (recWeather?.reason) {
            lines.push(`• 天气说明：${recWeather.reason}`);
          }
        }
        parts.push(lines.join("\n"));
      } else {
        const stdInfo = trip.standard?.standard;
        const hotels = trip.hotels?.items ?? [];
        const train = trip.train;
        const returnTrain = trip.return_train;
        const transit = trip.local_transit;

        let header: string;
        if (needs.has("train") && fromCity && train?.status !== "same_city") {
          header = `**${fromCity} → ${destCity} 差旅方案**`;
        } else if ([...needs].every((n) => n === "standard" || n === "hotel")) {
          header = `**${destCity} 差标与协议酒店**`;
        } else {
          header = `**${destCity} 出行参考信息**`;
        }
        const lines = [header];

        if ((needs.has("standard") || needs.has("hotel")) && stdInfo) {
          lines.push(
            `• 您的差标（${stdInfo.cityTier}）：${stdInfo.trainSeat} / ${stdInfo.flightClass}，住宿上限 ¥${stdInfo.hotelLimit}/晚，餐补 ¥${stdInfo.mealAllowance}/天。`,
          );
        } else if ((needs.has("standard") || needs.has("hotel")) && trip.standard?.reason) {
          lines.push(`• 差标提示：${trip.standard.reason}`);
        }
        if (needs.has("hotel")) {
          if (hotels.length > 0) {
            const names = hotels
              .slice(0, 2)
              .map((h) => `${h.hotelName}（¥${h.corpPrice}）`)
              .join("、");
            lines.push(`• 协议酒店推荐：${names}（详情见下方卡片）。`);
          } else {
            lines.push("• 协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·企业商旅」选择。");
          }
        }
        if (needs.has("weather")) {
          if (weather?.status === "ok" && weather.casts && weather.casts.length > 0) {
            const c0 = weather.casts[0];
            lines.push(
              `• 天气实况：${c0.date} 白天${c0.dayweather} ${c0.daytemp}℃，夜间${c0.nightweather} ${c0.nighttemp}℃。`,
            );
          } else {
            lines.push(`• 天气说明：${weather?.reason ?? "未获取实时天气"}`);
          }
        }
        if (needs.has("train") && train) {
          if (train.status === "same_city") {
            lines.push(`• 车次提示：${train.reason ?? "同城无需跨城车次。"}`);
          } else if (train.status === "ok" && train.items.length > 0) {
            const topTr = train.items[0];
            const priceTxt = topTr.second_price ? `¥${topTr.second_price}` : "以12306为准";
            lines.push(
              `• 去程高铁：${topTr.train_no}（${topTr.from_station} ${topTr.depart_time} → ${topTr.to_station} ${topTr.arrive_time}，历时 ${topTr.duration}，二等座 ${topTr.second_class} / ${priceTxt}）。`,
            );
          } else {
            lines.push(`• 去程提示：${train.reason || train.fallback_hint || ""}`);
          }
        }
        if (returnTrain) {
          if (returnTrain.status === "ok" && returnTrain.items.length > 0) {
            const topRet = returnTrain.items[0];
            const retPrice = topRet.second_price ? `¥${topRet.second_price}` : "以12306为准";
            lines.push(
              `• 返程高铁：${topRet.train_no}（${topRet.from_station} ${topRet.depart_time} → ${topRet.to_station} ${topRet.arrive_time}，历时 ${topRet.duration}，二等座 ${topRet.second_class} / ${retPrice}）。`,
            );
          } else {
            lines.push(`• 返程提示：${returnTrain.reason || returnTrain.fallback_hint || ""}`);
          }
        }
        if (needs.has("transit") && transit?.status === "ok") {
          const taxiTxt = transit.taxi_cost ? `，预估打车 ¥${transit.taxi_cost}` : "";
          lines.push(
            `• 市内接驳：${transit.from_place} → ${transit.to_place} 约 ${transit.distance_km}km，驾车约 ${transit.duration_min} 分钟${taxiTxt}。`,
          );
        }
        parts.push(lines.join("\n"));
      }
    }
  }

  if (prefill?.prefill) {
    const p = prefill.prefill;
    const amtTxt = p.amount ? `¥${p.amount}` : "待填";
    const breakdownTxt = p.amountBreakdown ? `（${p.amountBreakdown}）` : "";
    parts.push(
      `• 已为您生成【${p.label}】预填单据（城市：${p.city || "未指定"}，日期：${p.startDate} ~ ${p.endDate}，预估金额：${amtTxt}${breakdownTxt}），请点击下方预填卡片核对后提交。`,
    );
  }

  if (finance?.summary) {
    const s = finance.summary;
    const budgets = s.budgets ?? [];
    const inv = s.unusedInvoices;
    const pending = s.pendingDocuments ?? [];
    const bText =
      budgets.map((b) => `${b.scopeLabel}可用 ¥${b.remainingAmount}`).join("；") ||
      "暂无当期预算记录";
    parts.push(
      `• 财务概览（${s.period}）：${bText}；未报销发票 ${inv.count} 张（共 ¥${inv.totalAmount}）；在途单据 ${pending.length} 笔。`,
    );
  }

  if (parts.length === 0) {
    return "我已就绪。您可以问我报销/费控/北森/12306规范、发送报错截图、查询天气差标或规划出差行程，也可一句话帮您预填单据。";
  }
  return parts.join("\n\n");
}

/** 离线规则路由 + 确定性并行执行 + 拼装合成（用于无 LLM_API_KEY 或主模型异常降级）。 */
export async function runFallbackChat(params: {
  req: AgentChatRequest;
  vision: VisionExtractResult;
  normalizedQuery: string;
  emitSse: SseEmitFn;
}): Promise<void> {
  const { req, vision, normalizedQuery, emitSse } = params;
  const ctx = new TurnContext({
    userContext: req.user_context,
    visionResult: vision,
    rawMessage: req.message,
    onStatus: (step) => emitSse("status", { step }),
  });

  ctx.emitStatus("正在分析问题意图与关键参数...");
  const route = ruleBasedRoute(normalizedQuery || req.message, req.user_context, vision);

  // 若同时包含 trip_plan 与 prefill_form，先注册屏障以复用预算协同
  if (route.intents.includes("trip_plan") && route.intents.includes("prefill_form")) {
    ctx.registerPendingTrip();
  }

  const qaPromise = route.intents.includes("policy_qa")
    ? executePolicySearch({ query: route.rewritten_query, system_tag: route.system_tag }, ctx)
    : Promise.resolve(null);

  const tripPromise = route.intents.includes("trip_plan")
    ? executeTripQuery(
        {
          needs: route.trip_needs,
          dest_city: route.dest_city,
          from_city: route.from_city,
          transit_origin: route.transit_origin,
          dest_address: route.dest_address,
          start_date: route.start_date,
          end_date: route.end_date,
          is_round_trip: route.is_round_trip,
        },
        ctx,
      )
    : Promise.resolve(null);

  const prefillPromise = route.intents.includes("prefill_form")
    ? executePrefillForm(
        {
          template_type: route.template_type,
          city: route.dest_city,
          start_date: route.start_date,
          end_date: route.end_date,
          amount: route.amount,
          reason: route.reason,
          is_round_trip: route.is_round_trip,
        },
        ctx,
      )
    : Promise.resolve(null);

  const financePromise = route.intents.includes("finance_query")
    ? executeFinanceQuery(ctx)
    : Promise.resolve(null);

  const [qa, trip, prefill, finance] = await Promise.all([
    qaPromise,
    tripPromise,
    prefillPromise,
    financePromise,
  ]);

  if (ctx.intents.size === 0) {
    ctx.intents.add("chitchat");
  }

  const finalText = deterministicSynthesize({
    route,
    vision,
    qa,
    trip,
    prefill,
    finance,
  });

  // 按分片流式推送正文，保持与 SSE 协议一致
  const chunkSize = 18;
  for (let i = 0; i < finalText.length; i += chunkSize) {
    emitSse("token", { delta: finalText.slice(i, i + chunkSize) });
  }

  for (const card of ctx.getOrderedCards()) {
    emitSse("card", card);
  }
  if (ctx.citations.length > 0) {
    emitSse("citation", { items: ctx.citations });
  }
  emitSse("done", {
    conversation_id: req.conversation_id ?? null,
    used_llm: false,
    intents: [...ctx.intents],
    full_text: finalText,
  });
}
