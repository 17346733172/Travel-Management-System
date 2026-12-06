import { calcTripDaysAndNights } from "./date-window.js";
import type { PrefillResult, TripQueryResult } from "../types/contracts.js";

const TRAVEL_TEMPLATES = new Set(["TRAVEL_REQUEST", "TRAVEL_EXPENSE"]);

function toPositiveFloat(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(String(val).trim());
  return Number.isFinite(num) && num > 0 ? num : null;
}

function formatCompactMoney(val: number): string {
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
}

/**
 * 预算协同：当行程规划与差旅预填单据同时存在且未手填金额时，
 * 自动汇总住宿、餐补、往返高铁与接驳打车费用并回填到预填草稿与卡片。
 */
export function enrichPrefillWithTrip(
  prefillResult: PrefillResult,
  tripResult: TripQueryResult | null | undefined,
  isRoundTripExplicit: boolean | null = null,
): PrefillResult {
  const prefill = prefillResult.prefill;
  if (!prefill) return prefillResult;
  if (!TRAVEL_TEMPLATES.has(prefill.templateType)) return prefillResult;
  if (String(prefill.amount ?? "").trim()) return prefillResult;
  if (!tripResult || tripResult.missing_city) return prefillResult;

  const tripNeeds = new Set(tripResult.trip_needs ?? []);
  if (tripNeeds.size === 1 && tripNeeds.has("weather")) return prefillResult;

  if (
    tripResult.standard == null &&
    tripResult.hotels == null &&
    tripResult.train == null &&
    tripResult.local_transit == null
  ) {
    return prefillResult;
  }

  const isRoundTrip = isRoundTripExplicit === true;
  const { days, nights } = calcTripDaysAndNights(prefill.startDate, prefill.endDate);

  const stdInfo = tripResult.standard?.standard;
  const hotelItems = tripResult.hotels?.items ?? [];
  const recItinerary = tripResult.recommended_itinerary;
  const recHotel = recItinerary?.accommodation?.recommended;

  let total = 0;
  const parts: string[] = [];
  const notes: string[] = [];

  // 1. 住宿费：仅在 nights > 0 时计算
  let hotelUnit = recHotel ? toPositiveFloat(recHotel.corpPrice) : null;
  if (hotelUnit === null && hotelItems.length > 0) {
    hotelUnit = toPositiveFloat(hotelItems[0].corpPrice);
  }
  if (hotelUnit === null && stdInfo) {
    hotelUnit = toPositiveFloat(stdInfo.hotelLimit);
  }
  if (hotelUnit !== null && nights > 0) {
    const hotelCost = hotelUnit * nights;
    total += hotelCost;
    parts.push(`住宿¥${formatCompactMoney(hotelUnit)}×${nights}晚`);
  }

  // 2. 餐补：按职级差标餐补 × 行程天数
  const mealUnit = stdInfo ? toPositiveFloat(stdInfo.mealAllowance) : null;
  if (mealUnit !== null) {
    const mealCost = mealUnit * days;
    total += mealCost;
    parts.push(`餐补¥${formatCompactMoney(mealUnit)}×${days}天`);
  }

  // 3. 往返高铁大交通
  const goPrimary = recItinerary?.outbound?.primary;
  const backPrimary = recItinerary?.return_trip?.primary;
  const goItems = tripResult.train?.items ?? [];
  const backItems = tripResult.return_train?.items ?? [];
  const goRef = goPrimary ?? goItems[0] ?? null;
  const backRef = backPrimary ?? backItems[0] ?? null;

  const goPrice = goRef ? toPositiveFloat(goRef.second_price) : null;
  const backPrice = backRef ? toPositiveFloat(backRef.second_price) : null;

  if (goPrice !== null && backPrice !== null) {
    const railCost = goPrice + backPrice;
    total += railCost;
    parts.push(`往返高铁¥${formatCompactMoney(railCost)}`);
  } else if (goPrice !== null) {
    const factor = nights > 0 || isRoundTrip ? 2 : 1;
    const railCost = goPrice * factor;
    total += railCost;
    const label = factor === 2 ? "往返高铁估算" : "单程高铁";
    parts.push(`${label}¥${formatCompactMoney(railCost)}`);
  } else if (backPrice !== null) {
    total += backPrice;
    parts.push(`返程高铁¥${formatCompactMoney(backPrice)}`);
  } else {
    notes.push("不含大交通");
  }

  // 4. 市内接驳打车费
  const transit = recItinerary?.local_transit ?? tripResult.local_transit;
  if (transit?.status === "ok") {
    const taxiUnit = toPositiveFloat(transit.taxi_cost);
    if (taxiUnit !== null) {
      const trips = nights > 0 || isRoundTrip ? 2 : 1;
      const taxiCost = taxiUnit * trips;
      total += taxiCost;
      parts.push(`接驳打车约¥${formatCompactMoney(taxiCost)}`);
    }
  }

  if (total <= 0) return prefillResult;

  let breakdown = parts.join(" + ");
  if (notes.length > 0) {
    breakdown = `${breakdown}（${notes.join("、")}）`;
  }

  const amountStr = total.toFixed(2);
  const updatedPrefill = {
    ...prefill,
    amount: amountStr,
    amountBreakdown: breakdown,
  };

  const updatedResult: PrefillResult = {
    ...prefillResult,
    prefill: updatedPrefill,
  };

  if (prefillResult.card) {
    updatedResult.card = {
      ...prefillResult.card,
      data: {
        ...prefillResult.card.data,
        amount: amountStr,
        amountBreakdown: breakdown,
      },
    };
  }

  return updatedResult;
}
