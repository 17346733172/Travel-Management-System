import {
  MAIN_HUB_STATIONS,
  durationToMinutes,
  isOvernightTrain,
  isTicketAvailable,
  parseHhmmMinutes,
} from "../clients/train-12306.js";
import type {
  CorpHotelItem,
  LocalTransitResult,
  RecommendedItinerary,
  RecommendedLeg,
  TrainItem,
  TrainQueryResult,
  TravelStandardInfo,
  TravelStandardResponse,
  TripNeedType,
  WeatherResult,
} from "../types/contracts.js";

const SEAT_FIELD_MAP: Record<string, keyof TrainItem> = {
  商务座: "business_class",
  一等座: "first_class",
  二等座: "second_class",
};

/** 根据子需求组合判定输出模式：多要素协同走推荐行程，单项查询保留列表视图。 */
export function determineViewMode(tripNeeds: TripNeedType[]): "itinerary" | "lookup" {
  const needs = new Set(tripNeeds);
  if (
    (needs.has("train") && needs.size > 1) ||
    (needs.has("hotel") && needs.has("transit")) ||
    needs.size >= 3
  ) {
    return "itinerary";
  }
  return "lookup";
}

/** 根据职级差标提取高铁优选席别。 */
export function getPreferredSeatLabel(standardInfo?: TravelStandardInfo | null): string {
  if (!standardInfo) return "二等座";
  const seatText = String(standardInfo.trainSeat ?? "");
  if (seatText.includes("商务")) return "商务座";
  if (seatText.includes("一等")) return "一等座";
  return "二等座";
}

/** 检查偏好席别是否有余票；缺少余票字段时返回 null（不误判为售罄）。 */
export function isSeatAvailable(
  trainItem: TrainItem | Record<string, unknown>,
  preferredSeat = "二等座",
): boolean | null {
  const field = SEAT_FIELD_MAP[preferredSeat] ?? "second_class";
  if (!(field in trainItem)) {
    return null;
  }
  return isTicketAvailable((trainItem as Record<string, unknown>)[field]);
}

function lookupStationTransitMin(
  station: string,
  transitMinByStation?: Record<string, number> | null,
): number | null {
  if (!transitMinByStation || !station) return null;
  const clean = station.trim();
  if (clean in transitMinByStation) return transitMinByStation[clean];
  if (!clean.endsWith("站") && `${clean}站` in transitMinByStation) {
    return transitMinByStation[`${clean}站`];
  }
  const stripped = clean.replace(/站$/, "");
  if (stripped in transitMinByStation) return transitMinByStation[stripped];
  return null;
}

export interface TrainScoreMeta {
  avail: boolean | null;
  total_min: number;
  rail_min: number;
  transit_min: number | null;
  used_transit: boolean;
  is_from_hub: boolean;
  is_comfortable_daytime: boolean;
  depart_time: string;
}

/** 按可购性、车型、时段合理性、枢纽站与门到门耗时对候选车次客观打分。 */
export function scoreTrainCandidate(
  tr: TrainItem,
  fromCity: string,
  toCity: string,
  preferredSeat = "二等座",
  transitMinByStation?: Record<string, number> | null,
): { score: number; meta: TrainScoreMeta } {
  let score = 0;
  const avail = isSeatAvailable(tr, preferredSeat);
  if (avail === true) score += 100;
  else if (avail === null) score += 50;
  else score -= 100;

  const trainNo = String(tr.train_no ?? "").trim().toUpperCase();
  if (trainNo.startsWith("G")) score += 20;
  else if (trainNo.startsWith("D") || trainNo.startsWith("C")) score += 12;

  const departTime = String(tr.depart_time ?? "");
  const arriveTime = String(tr.arrive_time ?? "");
  const duration = String(tr.duration ?? "");
  const railMin =
    typeof tr.duration_min === "number" && tr.duration_min > 0
      ? Math.trunc(tr.duration_min)
      : durationToMinutes(duration);

  const isOvernight =
    typeof tr.is_overnight === "boolean"
      ? tr.is_overnight
      : isOvernightTrain(departTime, arriveTime, duration);

  const depMin = parseHhmmMinutes(departTime);
  const arrMin = parseHhmmMinutes(arriveTime);

  if (isOvernight) score -= 35;
  if (arrMin !== null && (arrMin < 390 || arrMin >= 1410)) score -= 20;
  if (depMin !== null && depMin < 390) score -= 15;

  const isComfortableDaytime =
    !isOvernight &&
    depMin !== null &&
    arrMin !== null &&
    depMin >= 420 &&
    depMin <= 1260 &&
    arrMin >= 420 &&
    arrMin <= 1380;
  if (isComfortableDaytime) score += 15;

  const cleanFrom = (fromCity || "").trim().replace(/市$/, "");
  const cleanTo = (toCity || "").trim().replace(/市$/, "");
  const fromStation = String(tr.from_station ?? "").trim();
  const toStation = String(tr.to_station ?? "").trim();

  const fromHubs = MAIN_HUB_STATIONS[cleanFrom];
  const toHubs = MAIN_HUB_STATIONS[cleanTo];
  const isFromHub = Boolean(fromHubs && fromHubs.has(fromStation));
  if (isFromHub) score += 12;
  if (toHubs && toHubs.has(toStation)) score += 6;

  const transitMin = lookupStationTransitMin(toStation, transitMinByStation);
  let totalMin: number;
  if (railMin < 9999) {
    totalMin = railMin + (transitMin ?? 0);
    score -= totalMin / 20;
  } else {
    totalMin = 9999 + (transitMin ?? 0);
  }

  return {
    score,
    meta: {
      avail,
      total_min: totalMin,
      rail_min: railMin,
      transit_min: transitMin,
      used_transit: transitMin !== null,
      is_from_hub: isFromHub,
      is_comfortable_daytime: isComfortableDaytime,
      depart_time: departTime,
    },
  };
}

function dedupeByTrainNo(items: TrainItem[]): TrainItem[] {
  const seen = new Set<string>();
  const deduped: TrainItem[] = [];
  for (const item of items) {
    const code = String(item.train_no ?? "").trim();
    if (code) {
      if (seen.has(code)) continue;
      seen.add(code);
    }
    deduped.push(item);
  }
  return deduped;
}

/** 从候选车次中选出 1 趟首推车次并过滤有效备选。 */
export function selectRecommendedTrains(
  trainRes: TrainQueryResult | null | undefined,
  fromCity: string,
  toCity: string,
  preferredSeat = "二等座",
  transitMinByStation?: Record<string, number> | null,
  maxAlternatives = 2,
): RecommendedLeg | null {
  if (!trainRes) return null;

  const status = String(trainRes.status ?? "unavailable");
  const rawItems = trainRes.items ?? [];
  const baseMeta = {
    status,
    source: trainRes.source ?? "12306 官方实时查询 (TS)",
    travel_date: trainRes.travel_date ?? "",
    policy_hint: trainRes.policy_hint ?? "",
  };

  if (status !== "ok" || rawItems.length === 0) {
    return {
      ...baseMeta,
      total_candidates: 0,
      all_sold_out: false,
      primary: null,
      reason_tags: [],
      alternatives: [],
      note: trainRes.reason || trainRes.fallback_hint || "",
    };
  }

  const candidates = dedupeByTrainNo(rawItems);
  const scoredPairs = candidates.map((item) => {
    const { score, meta } = scoreTrainCandidate(
      item,
      fromCity,
      toCity,
      preferredSeat,
      transitMinByStation,
    );
    return { score, meta, item };
  });

  scoredPairs.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.meta.total_min !== b.meta.total_min) return a.meta.total_min - b.meta.total_min;
    return a.meta.depart_time.localeCompare(b.meta.depart_time);
  });

  const primaryItem = scoredPairs[0].item;
  const primaryMeta = scoredPairs[0].meta;
  const primaryAvail = primaryMeta.avail;
  const allSoldOut = primaryAvail === false;

  const alternatives: TrainItem[] = [];
  for (const entry of scoredPairs.slice(1)) {
    if (!allSoldOut && entry.meta.avail === false) continue;
    alternatives.push(entry.item);
    if (alternatives.length >= maxAlternatives) break;
  }

  const reasonTags: string[] = [];
  if (allSoldOut) {
    reasonTags.push("当前需候补");
  } else if (primaryAvail === true) {
    reasonTags.push(`${preferredSeat}有票`);
  }

  const comparablePool = scoredPairs
    .map((e) => e.meta)
    .filter((m) => allSoldOut || m.avail !== false);
  const validTotals = comparablePool.map((m) => m.total_min).filter((t) => t < 9999);
  if (
    validTotals.length > 0 &&
    primaryMeta.total_min < 9999 &&
    primaryMeta.total_min <= Math.min(...validTotals)
  ) {
    reasonTags.push(primaryMeta.used_transit ? "门到门最快" : "耗时最短");
  }

  if (primaryMeta.is_from_hub && reasonTags.length < 3) {
    const fromStation = String(primaryItem.from_station ?? "").trim();
    if (fromStation) {
      reasonTags.push(`${fromStation}始发`);
    }
  }

  if (primaryMeta.is_comfortable_daytime && reasonTags.length < 3) {
    reasonTags.push("日间直达");
  }

  let note = "";
  if (allSoldOut) {
    note =
      `当前日期直达车次${preferredSeat}暂无余票，` +
      "以下按耗时与时段推荐候补参考车次，建议 12306 候补或调整出行方案。";
  }

  return {
    ...baseMeta,
    total_candidates: Number(trainRes.total_count ?? candidates.length),
    all_sold_out: allSoldOut,
    primary: primaryItem,
    reason_tags: reasonTags.slice(0, 3),
    alternatives,
    note,
  };
}

/** 组装统一的结构化推荐行程对象。 */
export function buildRecommendedItinerary(params: {
  outbound: RecommendedLeg | null;
  returnTrip: RecommendedLeg | null;
  localTransit: LocalTransitResult | null;
  stdRes: TravelStandardResponse | null;
  hotelItems: CorpHotelItem[];
  weatherRes: WeatherResult | null;
  needs: Set<TripNeedType>;
}): RecommendedItinerary {
  const { outbound, returnTrip, localTransit, stdRes, hotelItems, weatherRes, needs } = params;

  let accommodation: RecommendedItinerary["accommodation"] = null;
  if (needs.has("hotel")) {
    const stdInfo = stdRes?.standard;
    const isOverseas = Boolean(stdRes?.isOverseas);
    let note = "";
    if (isOverseas) {
      note = stdRes?.reason ?? "境外地区暂未接入直连协议酒店库。";
    } else if (hotelItems.length === 0) {
      note = "协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·企业商旅」选择。";
    }
    accommodation = {
      hotel_limit: stdInfo?.hotelLimit ?? null,
      recommended: hotelItems[0] ?? null,
      alternatives: hotelItems.slice(1, 2),
      note,
    };
  }

  return {
    outbound,
    local_transit: needs.has("transit") ? localTransit : null,
    accommodation,
    return_trip: returnTrip,
    weather: needs.has("weather") ? weatherRes : null,
  };
}
