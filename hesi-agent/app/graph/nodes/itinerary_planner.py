"""行程优选决策模块：在多要素差旅场景下完成模式判定、车次多维打分择优与行程结构组装。"""

from typing import Any, Literal, Optional
from app.schemas import TripNeedType
from app.tools.external_tools import (
    MAIN_HUB_STATIONS,
    _duration_to_minutes,
    _is_overnight_train,
    _is_ticket_available,
    _parse_hhmm_minutes,
)

SEAT_FIELD_MAP: dict[str, str] = {
    "商务座": "business_class",
    "一等座": "first_class",
    "二等座": "second_class",
}


def determine_view_mode(trip_needs: list[TripNeedType]) -> Literal["itinerary", "lookup"]:
    """根据子需求组合判定输出模式：多要素协同走推荐行程，单项查询保留列表视图。"""
    needs = set(trip_needs)
    if ("train" in needs and len(needs) > 1) or needs >= {"hotel", "transit"} or len(needs) >= 3:
        return "itinerary"
    return "lookup"


def get_preferred_seat_label(standard_info: Optional[dict[str, Any]]) -> str:
    """根据职级差标提取高铁优选席别。"""
    if not standard_info:
        return "二等座"
    seat_text = str(standard_info.get("trainSeat") or "")
    if "商务" in seat_text:
        return "商务座"
    if "一等" in seat_text:
        return "一等座"
    return "二等座"


def is_seat_available(
    train_item: dict[str, Any], preferred_seat: str = "二等座"
) -> Optional[bool]:
    """检查偏好席别是否有余票；缺少余票字段时返回 None（不误判为售罄）。"""
    field = SEAT_FIELD_MAP.get(preferred_seat, "second_class")
    if field not in train_item:
        return None
    return _is_ticket_available(train_item.get(field))


def _lookup_station_transit_min(
    station: str, transit_min_by_station: Optional[dict[str, int]]
) -> Optional[int]:
    """兼容带或不带“站”后缀匹配到达站接驳耗时。"""
    if not transit_min_by_station or not station:
        return None
    clean = station.strip()
    if clean in transit_min_by_station:
        return transit_min_by_station[clean]
    if not clean.endswith("站") and f"{clean}站" in transit_min_by_station:
        return transit_min_by_station[f"{clean}站"]
    stripped = clean.rstrip("站")
    if stripped in transit_min_by_station:
        return transit_min_by_station[stripped]
    return None


def score_train_candidate(
    tr: dict[str, Any],
    from_city: str,
    to_city: str,
    preferred_seat: str = "二等座",
    transit_min_by_station: Optional[dict[str, int]] = None,
) -> tuple[float, dict[str, Any]]:
    """按可购性、车型、时段合理性、枢纽站与门到门耗时对候选车次客观打分。"""
    score = 0.0
    avail = is_seat_available(tr, preferred_seat)
    if avail is True:
        score += 100.0
    elif avail is None:
        score += 50.0
    else:
        score -= 100.0

    train_no = str(tr.get("train_no") or "").strip().upper()
    if train_no.startswith("G"):
        score += 20.0
    elif train_no.startswith(("D", "C")):
        score += 12.0

    depart_time = str(tr.get("depart_time") or "")
    arrive_time = str(tr.get("arrive_time") or "")
    duration = str(tr.get("duration") or "")
    raw_dur_min = tr.get("duration_min")
    rail_min = (
        int(raw_dur_min)
        if isinstance(raw_dur_min, (int, float)) and raw_dur_min > 0
        else _duration_to_minutes(duration)
    )
    is_overnight = (
        bool(tr["is_overnight"])
        if "is_overnight" in tr
        else _is_overnight_train(depart_time, arrive_time, duration)
    )

    dep_min = _parse_hhmm_minutes(depart_time)
    arr_min = _parse_hhmm_minutes(arrive_time)

    if is_overnight:
        score -= 35.0
    if arr_min is not None and (arr_min < 390 or arr_min >= 1410):
        score -= 20.0
    if dep_min is not None and dep_min < 390:
        score -= 15.0

    is_comfortable_daytime = (
        not is_overnight
        and dep_min is not None
        and arr_min is not None
        and 420 <= dep_min <= 1260
        and 420 <= arr_min <= 1380
    )
    if is_comfortable_daytime:
        score += 15.0

    clean_from = (from_city or "").strip().rstrip("市")
    clean_to = (to_city or "").strip().rstrip("市")
    from_station = str(tr.get("from_station") or "").strip()
    to_station = str(tr.get("to_station") or "").strip()

    from_hubs = MAIN_HUB_STATIONS.get(clean_from, set())
    to_hubs = MAIN_HUB_STATIONS.get(clean_to, set())
    is_from_hub = bool(from_hubs and from_station in from_hubs)
    if is_from_hub:
        score += 12.0
    if to_hubs and to_station in to_hubs:
        score += 6.0

    transit_min = _lookup_station_transit_min(to_station, transit_min_by_station)
    if rail_min < 9999:
        total_min = rail_min + (transit_min if transit_min is not None else 0)
        score -= total_min / 20.0
    else:
        total_min = 9999 + (transit_min if transit_min is not None else 0)

    meta = {
        "avail": avail,
        "total_min": total_min,
        "rail_min": rail_min,
        "transit_min": transit_min,
        "used_transit": transit_min is not None,
        "is_from_hub": is_from_hub,
        "is_comfortable_daytime": is_comfortable_daytime,
        "depart_time": depart_time,
    }
    return score, meta


def _dedupe_by_train_no(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """防御性按非空 train_no 去重。"""
    seen: set[str] = set()
    deduped: list[dict[str, Any]] = []
    for item in items:
        code = str(item.get("train_no") or "").strip()
        if code:
            if code in seen:
                continue
            seen.add(code)
        deduped.append(item)
    return deduped


def select_recommended_trains(
    train_res: Optional[dict[str, Any]],
    from_city: str,
    to_city: str,
    preferred_seat: str = "二等座",
    transit_min_by_station: Optional[dict[str, int]] = None,
    max_alternatives: int = 2,
) -> Optional[dict[str, Any]]:
    """从候选车次中选出 1 趟首推车次并过滤有效备选。"""
    if train_res is None:
        return None

    status = str(train_res.get("status") or "unavailable")
    raw_items = train_res.get("items") or []
    base_meta = {
        "status": status,
        "source": train_res.get("source") or "12306 官方实时查询 (MCP)",
        "travel_date": train_res.get("travel_date") or "",
        "policy_hint": train_res.get("policy_hint") or "",
    }

    if status != "ok" or not raw_items:
        return {
            **base_meta,
            "total_candidates": 0,
            "all_sold_out": False,
            "primary": None,
            "reason_tags": [],
            "alternatives": [],
            "note": train_res.get("reason") or train_res.get("fallback_hint") or "",
        }

    candidates = _dedupe_by_train_no(list(raw_items))
    scored_pairs: list[tuple[float, int, str, dict[str, Any], dict[str, Any]]] = []
    for item in candidates:
        sc, meta = score_train_candidate(
            item,
            from_city=from_city,
            to_city=to_city,
            preferred_seat=preferred_seat,
            transit_min_by_station=transit_min_by_station,
        )
        scored_pairs.append((sc, -meta["total_min"], meta["depart_time"], item, meta))

    # 按得分降序、总耗时升序、发车时间升序排列
    scored_pairs.sort(key=lambda x: (-x[0], -x[1], x[2]))

    primary_item = scored_pairs[0][3]
    primary_meta = scored_pairs[0][4]
    primary_avail = primary_meta["avail"]
    all_sold_out = primary_avail is False

    alternatives: list[dict[str, Any]] = []
    for _, _, _, item, meta in scored_pairs[1:]:
        if not all_sold_out and meta["avail"] is False:
            continue
        alternatives.append(item)
        if len(alternatives) >= max_alternatives:
            break

    # 生成客观推荐理由标签（最多 3 个）
    reason_tags: list[str] = []
    if all_sold_out:
        reason_tags.append("当前需候补")
    elif primary_avail is True:
        reason_tags.append(f"{preferred_seat}有票")

    comparable_pool = [
        m for _, _, _, _, m in scored_pairs if (all_sold_out or m["avail"] is not False)
    ]
    valid_totals = [m["total_min"] for m in comparable_pool if m["total_min"] < 9999]
    if (
        valid_totals
        and primary_meta["total_min"] < 9999
        and primary_meta["total_min"] <= min(valid_totals)
    ):
        reason_tags.append("门到门最快" if primary_meta["used_transit"] else "耗时最短")

    if primary_meta["is_from_hub"] and len(reason_tags) < 3:
        from_station = str(primary_item.get("from_station") or "").strip()
        if from_station:
            reason_tags.append(f"{from_station}始发")

    if primary_meta["is_comfortable_daytime"] and len(reason_tags) < 3:
        reason_tags.append("日间直达")

    note = ""
    if all_sold_out:
        note = (
            f"当前日期直达车次{preferred_seat}暂无余票，"
            "以下按耗时与时段推荐候补参考车次，建议 12306 候补或调整出行方案。"
        )

    return {
        **base_meta,
        "total_candidates": int(train_res.get("total_count") or len(candidates)),
        "all_sold_out": all_sold_out,
        "primary": primary_item,
        "reason_tags": reason_tags[:3],
        "alternatives": alternatives,
        "note": note,
    }


def build_recommended_itinerary(
    outbound: Optional[dict[str, Any]],
    return_trip: Optional[dict[str, Any]],
    local_transit: Optional[dict[str, Any]],
    std_res: Optional[dict[str, Any]],
    hotel_items: list[dict[str, Any]],
    weather_res: Optional[dict[str, Any]],
    needs: set[TripNeedType],
) -> dict[str, Any]:
    """组装统一的结构化推荐行程对象。"""
    accommodation: Optional[dict[str, Any]] = None
    if "hotel" in needs:
        std_info = (std_res or {}).get("standard") or {}
        is_overseas = bool(std_res and std_res.get("isOverseas"))
        note = ""
        if is_overseas:
            note = (std_res or {}).get("reason") or "境外地区暂未接入直连协议酒店库。"
        elif not hotel_items:
            note = "协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·合思商旅」选择。"
        accommodation = {
            "hotel_limit": std_info.get("hotelLimit"),
            "recommended": hotel_items[0] if hotel_items else None,
            "alternatives": hotel_items[1:2],
            "note": note,
        }

    return {
        "outbound": outbound,
        "local_transit": local_transit if "transit" in needs else None,
        "accommodation": accommodation,
        "return_trip": return_trip,
        "weather": weather_res if "weather" in needs else None,
    }
