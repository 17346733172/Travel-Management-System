"""预算协同节点：当行程规划与预填单据同时存在且未手填金额时，自动汇总参考预算与明细。"""

from datetime import datetime
from typing import Any, Optional


TRAVEL_TEMPLATES = {"TRAVEL_REQUEST", "TRAVEL_EXPENSE"}


def _to_positive_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        num = float(str(val).strip())
        return num if num > 0 else None
    except (ValueError, TypeError):
        return None


def _calc_trip_days(start_date: str, end_date: str) -> tuple[int, int]:
    """根据起止日期计算行程天数（含首尾，最小 1）与住宿晚数。"""
    try:
        s = datetime.strptime((start_date or "")[:10], "%Y-%m-%d").date()
        e = datetime.strptime((end_date or start_date)[:10], "%Y-%m-%d").date()
        days = max(1, (e - s).days + 1)
        nights = max(0, days - 1)
        return days, nights
    except ValueError:
        return 1, 0


async def enrich_prefill_node(state: dict[str, Any]) -> dict[str, Any]:
    """汇聚多路结果后，把行程规划的真实酒店/餐补/车票/接驳费用同步回填到预填单据草稿。"""
    prefill_result = state.get("prefill_result") or {}
    trip_result = state.get("trip_result") or {}

    prefill = prefill_result.get("prefill")
    if not prefill:
        return {}
    if prefill.get("templateType") not in TRAVEL_TEMPLATES:
        return {}
    if str(prefill.get("amount") or "").strip():
        return {}
    if not trip_result or trip_result.get("missing_city"):
        return {}

    trip_needs = set(trip_result.get("trip_needs") or [])
    if trip_needs == {"weather"}:
        return {}
    if not any(
        trip_result.get(k) is not None
        for k in ("standard", "hotels", "train", "local_transit")
    ):
        return {}

    route = state.get("route")
    is_round_trip = bool(route and getattr(route, "is_round_trip", None) is True)

    days, nights = _calc_trip_days(
        prefill.get("startDate", ""), prefill.get("endDate", "")
    )

    std_info = (trip_result.get("standard") or {}).get("standard") or {}
    hotel_items = (trip_result.get("hotels") or {}).get("items") or []
    rec_itinerary = trip_result.get("recommended_itinerary") or {}
    rec_hotel = (rec_itinerary.get("accommodation") or {}).get("recommended")

    total = 0.0
    parts: list[str] = []
    notes: list[str] = []

    # 1. 住宿费：优先推荐行程首推协议酒店，其次协议酒店列表首项，无则取职级差标住宿上限
    hotel_unit = None
    if isinstance(rec_hotel, dict):
        hotel_unit = _to_positive_float(rec_hotel.get("corpPrice"))
    if hotel_unit is None and hotel_items:
        hotel_unit = _to_positive_float(hotel_items[0].get("corpPrice"))
    if hotel_unit is None:
        hotel_unit = _to_positive_float(std_info.get("hotelLimit"))
    if hotel_unit is not None and nights > 0:
        hotel_cost = hotel_unit * nights
        total += hotel_cost
        parts.append(f"住宿¥{hotel_unit:g}×{nights}晚")

    # 2. 餐补：按职级差标餐补 × 行程天数
    meal_unit = _to_positive_float(std_info.get("mealAllowance"))
    if meal_unit is not None:
        meal_cost = meal_unit * days
        total += meal_cost
        parts.append(f"餐补¥{meal_unit:g}×{days}天")

    # 3. 往返高铁大交通：优先读取推荐行程首推去程/返程车次二等座票价
    go_primary = (rec_itinerary.get("outbound") or {}).get("primary")
    back_primary = (rec_itinerary.get("return_trip") or {}).get("primary")
    go_items = (trip_result.get("train") or {}).get("items") or []
    back_items = (trip_result.get("return_train") or {}).get("items") or []
    go_ref = go_primary if isinstance(go_primary, dict) else (go_items[0] if go_items else None)
    back_ref = (
        back_primary
        if isinstance(back_primary, dict)
        else (back_items[0] if back_items else None)
    )
    go_price = _to_positive_float(go_ref.get("second_price")) if go_ref else None
    back_price = _to_positive_float(back_ref.get("second_price")) if back_ref else None

    if go_price is not None and back_price is not None:
        rail_cost = go_price + back_price
        total += rail_cost
        parts.append(f"往返高铁¥{rail_cost:g}")
    elif go_price is not None:
        factor = 2 if (nights > 0 or is_round_trip) else 1
        rail_cost = go_price * factor
        total += rail_cost
        label = "往返高铁估算" if factor == 2 else "单程高铁"
        parts.append(f"{label}¥{rail_cost:g}")
    elif back_price is not None:
        total += back_price
        parts.append(f"返程高铁¥{back_price:g}")
    else:
        notes.append("不含大交通")

    # 4. 市内接驳打车费（优先取与推荐行程绑定的接驳方案）
    transit = rec_itinerary.get("local_transit") or trip_result.get("local_transit") or {}
    if transit.get("status") == "ok":
        taxi_unit = _to_positive_float(transit.get("taxi_cost"))
        if taxi_unit is not None:
            trips = 2 if (nights > 0 or is_round_trip) else 1
            taxi_cost = taxi_unit * trips
            total += taxi_cost
            parts.append(f"接驳打车约¥{taxi_cost:g}")

    if total <= 0:
        return {}

    breakdown = " + ".join(parts)
    if notes:
        breakdown = f"{breakdown}（{'、'.join(notes)}）"

    updated_prefill = {
        **prefill,
        "amount": f"{total:.2f}",
        "amountBreakdown": breakdown,
    }
    updated_result: dict[str, Any] = {
        **prefill_result,
        "prefill": updated_prefill,
    }
    card = prefill_result.get("card")
    if isinstance(card, dict):
        card_data = card.get("data") if isinstance(card.get("data"), dict) else {}
        updated_result["card"] = {
            **card,
            "data": {
                **card_data,
                "amount": f"{total:.2f}",
                "amountBreakdown": breakdown,
            },
        }

    return {"prefill_result": updated_result}
