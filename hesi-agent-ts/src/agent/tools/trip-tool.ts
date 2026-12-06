import type { AgentTool } from "@earendil-works/pi-agent-core";
import { arr, bool, obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import { queryAmapGeoAndWeather, queryAmapLocalTransit } from "../../clients/amap-weather.js";
import { hesiClient } from "../../clients/hesi-client.js";
import { queryTrainTickets } from "../../clients/train-12306.js";
import { fixCrossYearIfNeeded, resolveTodayIso } from "../../domain/date-window.js";
import {
  buildRecommendedItinerary,
  determineViewMode,
  getPreferredSeatLabel,
  isSeatAvailable,
  selectRecommendedTrains,
} from "../../domain/itinerary-planner.js";
import type {
  CardItem,
  CorpHotelItem,
  CorpHotelsResponse,
  LocalTransitResult,
  RecommendedLeg,
  TrainItem,
  TrainQueryResult,
  TravelStandardResponse,
  TripNeedType,
  TripQueryResult,
  WeatherResult,
} from "../../types/contracts.js";
import type { TurnContext } from "../turn-context.js";

const VALID_TRIP_NEEDS: TripNeedType[] = ["weather", "standard", "hotel", "train", "transit"];

export interface TripQueryInput {
  needs: TripNeedType[];
  dest_city?: string;
  from_city?: string;
  transit_origin?: string;
  dest_address?: string;
  start_date?: string;
  end_date?: string;
  is_round_trip?: boolean | null;
}

export function normalizeTripNeeds(rawNeeds: readonly string[] | undefined): TripNeedType[] {
  const validSet = new Set<string>(VALID_TRIP_NEEDS);
  const seen = new Set<TripNeedType>();
  const ordered: TripNeedType[] = [];
  for (const item of rawNeeds ?? []) {
    if (validSet.has(item) && !seen.has(item as TripNeedType)) {
      const typed = item as TripNeedType;
      seen.add(typed);
      ordered.push(typed);
    }
  }
  if (ordered.length === 0) {
    return [...VALID_TRIP_NEEDS];
  }
  if (seen.has("hotel") && !seen.has("standard")) {
    ordered.unshift("standard");
  }
  return ordered;
}

function buildStatusText(
  needs: Set<TripNeedType>,
  destCity: string,
  fromCity: string,
  isSameCity: boolean,
): string {
  if (needs.size === 1 && needs.has("weather")) {
    return `正在查询 ${destCity} 实时天气...`;
  }
  if ([...needs].every((n) => n === "standard" || n === "hotel")) {
    return needs.has("hotel")
      ? `正在查询 ${destCity} 职级差标与协议酒店...`
      : `正在查询 ${destCity} 职级差标基准...`;
  }
  if (needs.size === 1 && needs.has("train")) {
    return isSameCity
      ? `正在核验 ${destCity} 车次查询条件...`
      : `正在查询 ${fromCity} → ${destCity} 12306 实时车次...`;
  }
  if (needs.size === 1 && needs.has("transit")) {
    return `正在规划 ${destCity} 市内接驳路线...`;
  }
  const labels: string[] = [];
  if (needs.has("standard") || needs.has("hotel")) labels.push("职级差标");
  if (needs.has("train") && !isSameCity) labels.push("12306 实时车次");
  if (needs.has("weather")) labels.push("高德天气");
  if (labels.length === 0) return `正在查询 ${destCity} 行程信息...`;
  return `正在并行查询${labels.join("、")}...`;
}

function buildTripCardTitle(
  needs: Set<TripNeedType>,
  destCity: string,
  fromCity: string,
  isSameCity: boolean,
): string {
  if (needs.size === 1 && needs.has("train")) {
    return isSameCity
      ? `${destCity} 车次查询提示`
      : `${fromCity} → ${destCity} 12306 实时车次`;
  }
  if (needs.size === 1 && needs.has("standard")) {
    return `${destCity} 职级差标基准`;
  }
  if ([...needs].every((n) => n === "standard" || n === "hotel")) {
    return `${destCity} 差标与协议酒店`;
  }
  if (needs.size === 1 && needs.has("transit")) {
    return `${destCity} 市内接驳路线`;
  }
  if (needs.has("train") && !isSameCity && fromCity) {
    return `${fromCity} → ${destCity} 差旅合规方案`;
  }
  return `${destCity} 差旅参考信息`;
}

function ensureStationSuffix(name: string): string {
  const s = name.trim();
  if (!s) return s;
  return s.endsWith("站") || s.endsWith("机场") || s.endsWith("航站楼") ? s : `${s}站`;
}

function compactLegForLlm(leg: RecommendedLeg | null | undefined): Record<string, unknown> | undefined {
  if (!leg) return undefined;
  const out: Record<string, unknown> = {
    status: leg.status,
    travel_date: leg.travel_date,
    all_sold_out: leg.all_sold_out,
    primary: leg.primary,
    reason_tags: leg.reason_tags,
    alternatives_count: leg.alternatives?.length ?? 0,
  };
  if (leg.note) out.note = leg.note;
  if (leg.policy_hint) out.policy_hint = leg.policy_hint;
  return out;
}

/** 剥离重复 card 与多余车次列表，避免模型在行程规划正文铺陈多趟车次。 */
export function compactTripEvidence(trip: TripQueryResult): Record<string, unknown> {
  if (trip.view_mode === "itinerary" && trip.recommended_itinerary) {
    const rec = trip.recommended_itinerary;
    const compactRec: Record<string, unknown> = {};
    const outLeg = compactLegForLlm(rec.outbound);
    if (outLeg) compactRec.outbound = outLeg;
    if (rec.local_transit) compactRec.local_transit = rec.local_transit;
    if (rec.accommodation) compactRec.accommodation = rec.accommodation;
    const retLeg = compactLegForLlm(rec.return_trip);
    if (retLeg) compactRec.return_trip = retLeg;
    if (rec.weather) compactRec.weather = rec.weather;

    const out: Record<string, unknown> = {
      missing_city: trip.missing_city,
      view_mode: "itinerary",
      trip_needs: trip.trip_needs,
      dest_city: trip.dest_city,
      recommended_itinerary: compactRec,
    };
    if (trip.from_city) out.from_city = trip.from_city;
    if (trip.standard) out.standard = trip.standard;
    return out;
  }

  const res: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(trip)) {
    if (k !== "card" && v !== null && v !== undefined) {
      res[k] = v;
    }
  }
  return res;
}

/** 纯业务执行：按 needs 并行查差标、协议酒店、12306 实时车次、市内接驳与天气，并生成卡片。 */
export async function executeTripQuery(
  input: TripQueryInput,
  ctx: TurnContext,
): Promise<TripQueryResult> {
  ctx.intents.add("trip_plan");

  try {
    const needsList = normalizeTripNeeds(input.needs);
    const needs = new Set<TripNeedType>(needsList);
    const needWeather = needs.has("weather");
    const needStandard = needs.has("standard");
    const needHotel = needs.has("hotel");
    const needTrain = needs.has("train");
    const needTransit = needs.has("transit");
    const isWeatherOnly = needs.size === 1 && needWeather;

    const userCtx = ctx.userContext;
    const todayIso = resolveTodayIso(userCtx.current_time);
    const destCity = (input.dest_city ?? "").trim().replace(/市$/, "");
    const fromCity = needTrain
      ? (input.from_city?.trim() || userCtx.base_city || "上海").trim().replace(/市$/, "")
      : (input.from_city ?? "").trim().replace(/市$/, "");

    if (!destCity) {
      let missingMsg: string;
      if (isWeatherOnly) {
        missingMsg = "请告诉我您想查询哪个城市的天气（如：深圳、上海、北京）。";
      } else if ([...needs].every((n) => n === "standard" || n === "hotel")) {
        missingMsg = "请告知目标城市（如：深圳、武汉、上海），我即可查询您的职级差标与协议酒店。";
      } else {
        missingMsg =
          "请告知具体出差目的地城市（如：武汉、上海、东莞），我即可按您的差标匹配真实车次、协议酒店与天气。";
      }
      const res: TripQueryResult = {
        missing_city: true,
        trip_needs: needsList,
        message: missingMsg,
      };
      ctx.lastTripResult = res;
      return res;
    }

    const startDate = fixCrossYearIfNeeded(input.start_date ?? "", ctx.rawMessage, todayIso);
    const endDate = fixCrossYearIfNeeded(
      input.end_date || startDate || "",
      ctx.rawMessage,
      todayIso,
    );

    const isSameCity = Boolean(needTrain && fromCity && fromCity === destCity);
    ctx.emitStatus(buildStatusText(needs, destCity, fromCity, isSameCity));

    const isRoundTrip = input.is_round_trip ?? null;
    ctx.lastTripIsRoundTrip = isRoundTrip;

    const hasReturn = Boolean(
      needTrain &&
        !isSameCity &&
        isRoundTrip !== false &&
        ((endDate && endDate !== startDate) || isRoundTrip === true),
    );
    const returnDate = endDate || startDate;

    // 第一阶段：按需并行请求差标、实时天气、12306 去程/返程车次
    const [stdSettled, weatherSettled, trainSettled, returnTrainSettled] =
      await Promise.allSettled([
        needStandard || needHotel
          ? hesiClient.getTravelStandard(userCtx.user_id, destCity)
          : Promise.resolve(null),
        needWeather
          ? queryAmapGeoAndWeather(destCity, startDate, endDate, todayIso)
          : Promise.resolve(null),
        needTrain && !isSameCity
          ? queryTrainTickets(fromCity, destCity, startDate, todayIso)
          : Promise.resolve(null),
        hasReturn
          ? queryTrainTickets(destCity, fromCity, returnDate, todayIso)
          : Promise.resolve(null),
      ]);

    const stdRes: TravelStandardResponse | null =
      stdSettled.status === "fulfilled"
        ? stdSettled.value
        : { found: false, error: String(stdSettled.reason) };

    const weatherRes: WeatherResult | null =
      weatherSettled.status === "fulfilled"
        ? weatherSettled.value
        : { status: "unavailable", reason: String(weatherSettled.reason) };

    let trainRes: TrainQueryResult | null = null;
    let returnTrainRes: TrainQueryResult | null = null;
    if (needTrain) {
      if (isSameCity) {
        trainRes = {
          status: "same_city",
          from_city: fromCity,
          to_city: destCity,
          reason: `出发地与目的地均为${destCity}，无需查询跨城高铁车次。`,
          items: [],
        };
      } else {
        trainRes =
          trainSettled.status === "fulfilled"
            ? trainSettled.value
            : { status: "unavailable", reason: String(trainSettled.reason), items: [] };
        if (hasReturn) {
          returnTrainRes =
            returnTrainSettled.status === "fulfilled"
              ? returnTrainSettled.value
              : { status: "unavailable", reason: String(returnTrainSettled.reason), items: [] };
        }
      }
    }

    // 第二阶段：协议酒店、车次优选决策与市内接驳
    const stdInfo = stdRes?.found ? (stdRes.standard ?? null) : null;
    const viewMode = determineViewMode(needsList);
    const preferredSeat = getPreferredSeatLabel(stdInfo);

    let hotelLimit: number | null = null;
    if (stdInfo?.hotelLimit) {
      const parsed = Number(stdInfo.hotelLimit);
      if (Number.isFinite(parsed)) hotelLimit = parsed;
    }

    if (needHotel || needTransit) {
      if (needHotel && needTransit) {
        ctx.emitStatus("正在匹配协议酒店与计算高德市内打车接驳...");
      } else if (needHotel) {
        ctx.emitStatus(`正在匹配 ${destCity} 协议酒店...`);
      } else {
        ctx.emitStatus(`正在计算 ${destCity} 市内打车接驳...`);
      }
    }

    let hotelsRes: CorpHotelsResponse | null = null;
    let hotelItems: CorpHotelItem[] = [];
    const isOverseas = Boolean(stdRes?.isOverseas);

    if (needHotel && !isOverseas) {
      try {
        hotelsRes = await hesiClient.getCorpHotels(destCity, hotelLimit);
        hotelItems = hotelsRes.items ?? [];
      } catch (err) {
        hotelsRes = {
          city: destCity,
          count: 0,
          items: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    } else if (needHotel && isOverseas) {
      hotelsRes = { city: destCity, count: 0, items: [], isOverseas: true };
    }

    let outboundPlan: RecommendedLeg | null = null;
    let returnPlan: RecommendedLeg | null = null;
    let localTransitRes: LocalTransitResult | null = null;

    const explicitTransitOrigin = (input.transit_origin ?? "").trim();
    const rawDestTarget = (input.dest_address ?? "").trim();
    const fallbackTarget =
      hotelItems.length > 0
        ? `${destCity}${(hotelItems[0].area ?? "").split("/")[0] ?? ""}`
        : destCity;

    if (needTransit) {
      const trainItems = trainRes?.items ?? [];
      const returnTrainItems = returnTrainRes?.items ?? [];

      let multiStationResolved = false;
      if (
        viewMode === "itinerary" &&
        !explicitTransitOrigin &&
        rawDestTarget &&
        trainRes?.status === "ok" &&
        trainItems.length > 0
      ) {
        const distinctStations: string[] = [];
        for (const item of trainItems) {
          const st = (item.to_station ?? "").trim();
          if (
            st &&
            !distinctStations.includes(st) &&
            isSeatAvailable(item, preferredSeat) !== false
          ) {
            distinctStations.push(st);
            if (distinctStations.length >= 2) break;
          }
        }

        if (distinctStations.length >= 2) {
          multiStationResolved = true;
          const stationResults = await Promise.all(
            distinctStations.map((st) =>
              queryAmapLocalTransit(destCity, ensureStationSuffix(st), rawDestTarget).catch(
                (): LocalTransitResult => ({ status: "unavailable" }),
              ),
            ),
          );
          const transitByStation: Record<string, LocalTransitResult> = {};
          const transitMinByStation: Record<string, number> = {};
          distinctStations.forEach((st, i) => {
            const res = stationResults[i];
            if (res?.status === "ok") {
              transitByStation[st] = res;
              if (typeof res.duration_min === "number") {
                transitMinByStation[st] = Math.trunc(res.duration_min);
              }
            }
          });

          outboundPlan = selectRecommendedTrains(
            trainRes,
            fromCity,
            destCity,
            preferredSeat,
            Object.keys(transitMinByStation).length > 0 ? transitMinByStation : null,
          );
          const chosenStation = (outboundPlan?.primary?.to_station ?? "").trim();
          if (chosenStation && transitByStation[chosenStation]) {
            localTransitRes = transitByStation[chosenStation];
          } else if (Object.keys(transitByStation).length > 0) {
            localTransitRes = Object.values(transitByStation)[0];
          } else if (fallbackTarget !== rawDestTarget) {
            const originFb = ensureStationSuffix(chosenStation || distinctStations[0]);
            localTransitRes = await queryAmapLocalTransit(destCity, originFb, fallbackTarget);
          } else {
            localTransitRes =
              stationResults[0] ?? { status: "unavailable", reason: "高德接驳定位失败" };
          }
        }
      }

      if (!multiStationResolved) {
        let primaryOut: TrainItem | null = trainItems[0] ?? null;
        if (viewMode === "itinerary" && needTrain) {
          outboundPlan = selectRecommendedTrains(trainRes, fromCity, destCity, preferredSeat);
          primaryOut = outboundPlan?.primary ?? null;
        }
        let primaryRet: TrainItem | null = returnTrainItems[0] ?? null;
        if (viewMode === "itinerary" && hasReturn) {
          returnPlan = selectRecommendedTrains(
            returnTrainRes,
            destCity,
            fromCity,
            preferredSeat,
          );
          primaryRet = returnPlan?.primary ?? null;
        }

        let stationOrigin: string;
        if (explicitTransitOrigin) {
          stationOrigin = explicitTransitOrigin;
        } else if (primaryOut?.to_station) {
          stationOrigin = ensureStationSuffix(primaryOut.to_station);
        } else if (primaryRet?.from_station) {
          stationOrigin = ensureStationSuffix(primaryRet.from_station);
        } else {
          stationOrigin = `${destCity}站`;
        }

        if (rawDestTarget) {
          localTransitRes = await queryAmapLocalTransit(destCity, stationOrigin, rawDestTarget);
          if (localTransitRes.status !== "ok" && fallbackTarget !== rawDestTarget) {
            localTransitRes = await queryAmapLocalTransit(destCity, stationOrigin, fallbackTarget);
          }
        } else {
          localTransitRes = await queryAmapLocalTransit(destCity, stationOrigin, fallbackTarget);
        }
      }
    }

    let recommendedItinerary = null;
    if (viewMode === "itinerary") {
      if (needTrain && outboundPlan === null) {
        outboundPlan = selectRecommendedTrains(trainRes, fromCity, destCity, preferredSeat);
      }
      if (hasReturn && returnPlan === null) {
        returnPlan = selectRecommendedTrains(returnTrainRes, destCity, fromCity, preferredSeat);
      }

      if (outboundPlan?.primary && trainRes) {
        trainRes = {
          ...trainRes,
          items: [outboundPlan.primary, ...outboundPlan.alternatives],
        };
      }
      if (returnPlan?.primary && returnTrainRes) {
        returnTrainRes = {
          ...returnTrainRes,
          items: [returnPlan.primary, ...returnPlan.alternatives],
        };
      }

      recommendedItinerary = buildRecommendedItinerary({
        outbound: outboundPlan,
        returnTrip: returnPlan,
        localTransit: localTransitRes,
        stdRes,
        hotelItems,
        weatherRes,
        needs,
      });
    }

    // 第三阶段：按需组装卡片（纯天气出 weather 卡；境外/未收录纯差标不生成误导卡片）
    let card: CardItem | null = null;
    const onlyStdOrHotel = [...needs].every((n) => n === "standard" || n === "hotel");
    if (isWeatherOnly) {
      card = {
        card_type: "weather",
        title: `${destCity} 实时天气预报`,
        data: {
          city: destCity,
          start_date: startDate,
          end_date: endDate || startDate,
          weather: weatherRes,
        },
      };
    } else if (onlyStdOrHotel && !stdRes?.found && hotelItems.length === 0) {
      card = null;
    } else {
      const includedSections = ["standard", "hotel", "train", "transit", "weather"].filter(
        (s) => needs.has(s as TripNeedType) || (s === "standard" && needHotel),
      );
      const cardStartDate = startDate || trainRes?.travel_date || "";
      card = {
        card_type: "trip_plan",
        title: buildTripCardTitle(needs, destCity, fromCity, isSameCity),
        data: {
          view_mode: viewMode,
          included_sections: includedSections,
          from_city: fromCity,
          dest_city: destCity,
          start_date: cardStartDate,
          end_date: endDate,
          standard: stdInfo,
          hotels: needHotel ? hotelItems : null,
          weather: needWeather ? weatherRes : null,
          train: needTrain ? trainRes : null,
          return_train: hasReturn ? returnTrainRes : null,
          local_transit: needTransit ? localTransitRes : null,
          recommended_itinerary: recommendedItinerary,
        },
      };
    }

    if (card) {
      ctx.addCard(card);
    }

    const result: TripQueryResult = {
      missing_city: false,
      view_mode: viewMode,
      trip_needs: needsList,
      from_city: fromCity,
      dest_city: destCity,
      standard: stdRes,
      hotels: hotelsRes,
      weather: weatherRes,
      train: trainRes,
      return_train: returnTrainRes,
      local_transit: localTransitRes,
      recommended_itinerary: recommendedItinerary,
      card,
    };
    ctx.lastTripResult = result;
    return result;
  } finally {
    // 无论成功或异常，务必释放同步屏障，防止并行 prefill 工具永久挂起
    ctx.resolvePendingTrip();
  }
}

const TripNeedSchema = oneOf(["weather", "standard", "hotel", "train", "transit"]);

const TripToolParams = obj({
  needs: arr(TripNeedSchema, {
    description:
      "按需最小化选择查询项：纯问天气传['weather']；纯问差标传['standard']；问协议酒店传['standard','hotel']；纯查高铁车次传['train']；纯查市内打车接驳传['transit']；明确规划完整出差行程才传['weather','standard','hotel','train','transit']",
  }),
  dest_city: opt(str({ description: "目的地城市名称（如 武汉、深圳、杭州、东京），不含'市'字" })),
  from_city: opt(
    str({
      description:
        "出发地城市名称；仅 needs 包含 train 且用户明确提及或需要跨城查询时填写，纯查天气/差标/酒店/接驳时留空",
    }),
  ),
  transit_origin: opt(str({ description: "市内接驳明确起点（如 深圳北站、浦东机场），未提及留空" })),
  dest_address: opt(str({ description: "目的地具体地址或园区（如 光谷软件园、南山科技园）" })),
  start_date: opt(str({ description: "开始日期 YYYY-MM-DD（跨年如12月问1月5日应填次年）" })),
  end_date: opt(str({ description: "结束日期 YYYY-MM-DD（单日查询与 start_date 相同）" })),
  is_round_trip: opt(bool({ description: "明确当天往返/往返/来回传 true，单程传 false，未提及省略" })),
});

export function createTripTool(
  ctx: TurnContext,
): AgentTool<typeof TripToolParams, { card: CardItem | null }> {
  return {
    name: "plan_trip_or_query_travel",
    label: "差标、天气、酒店、12306 车次与行程规划",
    description:
      "按需查询目的地天气、个人职级差标（住宿上限/餐补/交通等级）、企业协议酒店、12306 实时高铁车次与票价、高德市内打车接驳，并执行门到门多到达站协同择优。支持单项查询与多要素行程规划。",
    parameters: TripToolParams,
    execute: async (_toolCallId, params) => {
      const result = await executeTripQuery(
        {
          needs: params.needs as TripNeedType[],
          dest_city: params.dest_city,
          from_city: params.from_city,
          transit_origin: params.transit_origin,
          dest_address: params.dest_address,
          start_date: params.start_date,
          end_date: params.end_date,
          is_round_trip: params.is_round_trip ?? null,
        },
        ctx,
      );
      const compact = compactTripEvidence(result);
      return {
        content: [{ type: "text", text: JSON.stringify(compact) }],
        details: { card: result.card ?? null },
      };
    },
  };
}
