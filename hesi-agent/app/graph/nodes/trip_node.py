"""行程规划单元：按 route.trip_needs 按需查询差标、协议酒店、12306 实时车次票价、高德市内接驳与实时天气。"""

import asyncio
from typing import Any, Optional
from app.graph.nodes.itinerary_planner import (
    build_recommended_itinerary,
    determine_view_mode,
    get_preferred_seat_label,
    is_seat_available,
    select_recommended_trains,
)
from app.schemas import CardItem, RouteDecision, TripNeedType, UserContext
from app.tools.external_tools import (
    query_amap_geo_and_weather,
    query_amap_local_transit,
    query_train_tickets,
)
from app.tools.hesi_client import hesi_client

DEFAULT_TRIP_NEEDS: list[TripNeedType] = ["weather", "standard", "hotel", "train", "transit"]


def _build_status_text(
    needs: set[TripNeedType], dest_city: str, from_city: str, is_same_city: bool
) -> str:
    if needs == {"weather"}:
        return f"正在查询 {dest_city} 实时天气..."
    if needs <= {"standard", "hotel"}:
        if "hotel" in needs:
            return f"正在查询 {dest_city} 职级差标与协议酒店..."
        return f"正在查询 {dest_city} 职级差标基准..."
    if needs == {"train"}:
        if is_same_city:
            return f"正在核验 {dest_city} 车次查询条件..."
        return f"正在查询 {from_city} → {dest_city} 12306 实时车次..."
    if needs == {"transit"}:
        return f"正在规划 {dest_city} 市内接驳路线..."

    labels: list[str] = []
    if "standard" in needs or "hotel" in needs:
        labels.append("职级差标")
    if "train" in needs and not is_same_city:
        labels.append("12306 实时车次")
    if "weather" in needs:
        labels.append("高德天气")
    if not labels:
        return f"正在查询 {dest_city} 行程信息..."
    return f"正在并行查询{'、'.join(labels)}..."


def _build_trip_card_title(
    needs: set[TripNeedType], dest_city: str, from_city: str, is_same_city: bool
) -> str:
    if needs == {"train"}:
        if is_same_city:
            return f"{dest_city} 车次查询提示"
        return f"{from_city} → {dest_city} 12306 实时车次"
    if needs == {"standard"}:
        return f"{dest_city} 职级差标基准"
    if needs <= {"standard", "hotel"}:
        return f"{dest_city} 差标与协议酒店"
    if needs == {"transit"}:
        return f"{dest_city} 市内接驳路线"
    if "train" in needs and not is_same_city and from_city:
        return f"{from_city} → {dest_city} 差旅合规方案"
    return f"{dest_city} 差旅参考信息"


async def trip_plan_node(state: dict[str, Any]) -> dict[str, Any]:
    route: RouteDecision = state["route"]
    if "trip_plan" not in route.intents:
        return {"trip_result": {}}

    needs_list: list[TripNeedType] = list(route.trip_needs or DEFAULT_TRIP_NEEDS)
    needs: set[TripNeedType] = set(needs_list)
    need_weather = "weather" in needs
    need_standard = "standard" in needs
    need_hotel = "hotel" in needs
    need_train = "train" in needs
    need_transit = "transit" in needs
    is_weather_only = needs == {"weather"}

    user_ctx: UserContext = state["user_context"]
    dest_city = (route.dest_city or "").strip()
    from_city = (
        (route.from_city or user_ctx.base_city or "上海").strip()
        if need_train
        else (route.from_city or "").strip()
    )

    if not dest_city:
        if is_weather_only:
            missing_msg = "请告诉我您想查询哪个城市的天气（如：深圳、上海、北京）。"
        elif needs <= {"standard", "hotel"}:
            missing_msg = "请告知目标城市（如：深圳、武汉、上海），我即可查询您的职级差标与协议酒店。"
        else:
            missing_msg = "请告知具体出差目的地城市（如：武汉、上海、东莞），我即可按您的差标匹配真实车次、协议酒店与天气。"
        return {
            "trip_result": {
                "missing_city": True,
                "trip_needs": needs_list,
                "message": missing_msg,
            }
        }

    is_same_city = bool(
        need_train and from_city and from_city.rstrip("市") == dest_city.rstrip("市")
    )

    queue = state.get("status_queue")
    if queue is not None:
        await queue.put(
            {"step": _build_status_text(needs, dest_city, from_city, is_same_city)}
        )

    today_str = (user_ctx.current_time or "")[:10]
    has_return = bool(
        need_train
        and not is_same_city
        and route.is_round_trip is not False
        and (
            (route.end_date and route.end_date != route.start_date)
            or route.is_round_trip is True
        )
    )
    return_date = route.end_date or route.start_date

    # 第一阶段：按需并行请求差标、实时天气、12306 去程/返程车次
    tasks: dict[str, Any] = {}
    if need_standard or need_hotel:
        tasks["standard"] = hesi_client.get_travel_standard(user_ctx.user_id, dest_city)
    if need_weather:
        tasks["weather"] = query_amap_geo_and_weather(
            dest_city, route.start_date, route.end_date, today_str=today_str
        )
    if need_train and not is_same_city:
        tasks["train"] = query_train_tickets(
            from_city, dest_city, route.start_date, today_str=today_str
        )
    if has_return:
        tasks["return_train"] = query_train_tickets(
            dest_city, from_city, return_date, today_str=today_str
        )

    results: dict[str, Any] = {}
    if tasks:
        keys = list(tasks.keys())
        raw_res = await asyncio.gather(*tasks.values(), return_exceptions=True)
        results = dict(zip(keys, raw_res))

    std_res: Optional[dict[str, Any]] = results.get("standard")
    if isinstance(std_res, Exception):
        std_res = {"found": False, "error": str(std_res)}

    weather_res: Optional[dict[str, Any]] = results.get("weather")
    if isinstance(weather_res, Exception):
        weather_res = {"status": "unavailable", "reason": str(weather_res)}

    train_res: Optional[dict[str, Any]] = None
    return_train_res: Optional[dict[str, Any]] = None
    if need_train:
        if is_same_city:
            train_res = {
                "status": "same_city",
                "from_city": from_city,
                "to_city": dest_city,
                "reason": f"出发地与目的地均为{dest_city}，无需查询跨城高铁车次。",
                "items": [],
            }
        else:
            raw_train = results.get("train")
            if isinstance(raw_train, Exception):
                train_res = {"status": "unavailable", "reason": str(raw_train), "items": []}
            else:
                train_res = raw_train

            if has_return:
                raw_ret = results.get("return_train")
                if isinstance(raw_ret, Exception):
                    return_train_res = {
                        "status": "unavailable",
                        "reason": str(raw_ret),
                        "items": [],
                    }
                else:
                    return_train_res = raw_ret

    # 第二阶段：按需查询协议酒店、车次优选决策与市内接驳
    std_info = std_res.get("standard") if (std_res and std_res.get("found")) else None
    view_mode = determine_view_mode(needs_list)
    preferred_seat = get_preferred_seat_label(std_info)

    hotel_limit = None
    if std_info:
        try:
            hotel_limit = float(std_info["hotelLimit"])
        except Exception:
            hotel_limit = None

    hotels_res: Optional[dict[str, Any]] = None
    hotel_items: list[dict[str, Any]] = []
    local_transit_res: Optional[dict[str, Any]] = None

    if need_hotel or need_transit:
        if queue is not None:
            if need_hotel and need_transit:
                await queue.put({"step": "正在匹配协议酒店与计算高德市内打车接驳..."})
            elif need_hotel:
                await queue.put({"step": f"正在匹配 {dest_city} 协议酒店..."})
            else:
                await queue.put({"step": f"正在计算 {dest_city} 市内打车接驳..."})

    is_overseas = bool(std_res and std_res.get("isOverseas"))
    if need_hotel and not is_overseas:
        try:
            hotels_res = await hesi_client.get_corp_hotels(dest_city, max_price=hotel_limit)
        except Exception as exc:
            hotels_res = {"city": dest_city, "count": 0, "items": [], "error": str(exc)}
        hotel_items = hotels_res.get("items") or []
    elif need_hotel and is_overseas:
        hotels_res = {"city": dest_city, "count": 0, "items": [], "isOverseas": True}
        hotel_items = []

    outbound_plan: Optional[dict[str, Any]] = None
    return_plan: Optional[dict[str, Any]] = None

    def _ensure_station_suffix(name: str) -> str:
        s = name.strip()
        return s if not s or s.endswith(("站", "机场", "航站楼")) else f"{s}站"

    explicit_transit_origin = (getattr(route, "transit_origin", "") or "").strip()
    raw_dest_target = route.dest_address.strip() if route.dest_address else ""
    fallback_target = (
        f"{dest_city}{hotel_items[0].get('area', '').split('/')[0]}"
        if hotel_items
        else dest_city
    )

    if need_transit:
        train_items = (train_res or {}).get("items") or []
        return_train_items = (return_train_res or {}).get("items") or []

        # 多到达站门到门协同择优（仅在行程模式、有具体目的地、未指定市内起点时触发）
        multi_station_resolved = False
        if (
            view_mode == "itinerary"
            and not explicit_transit_origin
            and raw_dest_target
            and isinstance(train_res, dict)
            and train_res.get("status") == "ok"
            and train_items
        ):
            distinct_stations: list[str] = []
            for item in train_items:
                st = str(item.get("to_station") or "").strip()
                if (
                    st
                    and st not in distinct_stations
                    and is_seat_available(item, preferred_seat) is not False
                ):
                    distinct_stations.append(st)
                    if len(distinct_stations) >= 2:
                        break

            if len(distinct_stations) >= 2:
                multi_station_resolved = True
                station_tasks = [
                    query_amap_local_transit(
                        dest_city, _ensure_station_suffix(st), raw_dest_target
                    )
                    for st in distinct_stations
                ]
                station_results = await asyncio.gather(
                    *station_tasks, return_exceptions=True
                )
                transit_by_station: dict[str, dict[str, Any]] = {}
                transit_min_by_station: dict[str, int] = {}
                for st, res in zip(distinct_stations, station_results):
                    if isinstance(res, dict) and res.get("status") == "ok":
                        transit_by_station[st] = res
                        dur_val = res.get("duration_min")
                        if isinstance(dur_val, (int, float)):
                            transit_min_by_station[st] = int(dur_val)

                outbound_plan = select_recommended_trains(
                    train_res,
                    from_city=from_city,
                    to_city=dest_city,
                    preferred_seat=preferred_seat,
                    transit_min_by_station=transit_min_by_station or None,
                )
                primary_train = (outbound_plan or {}).get("primary") or {}
                chosen_station = str(primary_train.get("to_station") or "").strip()
                if chosen_station in transit_by_station:
                    local_transit_res = transit_by_station[chosen_station]
                elif transit_by_station:
                    local_transit_res = next(iter(transit_by_station.values()))
                elif fallback_target != raw_dest_target:
                    origin_fb = _ensure_station_suffix(
                        chosen_station or distinct_stations[0]
                    )
                    local_transit_res = await query_amap_local_transit(
                        dest_city, origin_fb, fallback_target
                    )
                else:
                    local_transit_res = next(
                        (r for r in station_results if isinstance(r, dict)),
                        {"status": "unavailable", "reason": "高德接驳定位失败"},
                    )

        if not multi_station_resolved:
            if view_mode == "itinerary" and need_train:
                outbound_plan = select_recommended_trains(
                    train_res,
                    from_city=from_city,
                    to_city=dest_city,
                    preferred_seat=preferred_seat,
                )
                primary_out = (outbound_plan or {}).get("primary")
            else:
                primary_out = train_items[0] if train_items else None

            if view_mode == "itinerary" and has_return:
                return_plan = select_recommended_trains(
                    return_train_res,
                    from_city=dest_city,
                    to_city=from_city,
                    preferred_seat=preferred_seat,
                )
                primary_ret = (return_plan or {}).get("primary")
            else:
                primary_ret = return_train_items[0] if return_train_items else None

            # 确定高德市内接驳起点：显式接驳起点 -> 去程首推到达站 -> 返程首推始发站 -> 城市主站
            if explicit_transit_origin:
                station_origin = explicit_transit_origin
            elif primary_out and primary_out.get("to_station"):
                station_origin = _ensure_station_suffix(str(primary_out["to_station"]))
            elif primary_ret and primary_ret.get("from_station"):
                station_origin = _ensure_station_suffix(str(primary_ret["from_station"]))
            else:
                station_origin = f"{dest_city}站"

            if raw_dest_target:
                local_transit_res = await query_amap_local_transit(
                    dest_city, station_origin, raw_dest_target
                )
                if (
                    local_transit_res.get("status") != "ok"
                    and fallback_target != raw_dest_target
                ):
                    local_transit_res = await query_amap_local_transit(
                        dest_city, station_origin, fallback_target
                    )
            else:
                local_transit_res = await query_amap_local_transit(
                    dest_city, station_origin, fallback_target
                )

    recommended_itinerary: Optional[dict[str, Any]] = None
    if view_mode == "itinerary":
        if need_train and outbound_plan is None:
            outbound_plan = select_recommended_trains(
                train_res,
                from_city=from_city,
                to_city=dest_city,
                preferred_seat=preferred_seat,
            )
        if has_return and return_plan is None:
            return_plan = select_recommended_trains(
                return_train_res,
                from_city=dest_city,
                to_city=from_city,
                preferred_seat=preferred_seat,
            )

        # 与首推结构保持 items[0] 一致，兼容历史卡片/评测断言
        if outbound_plan and outbound_plan.get("primary") and isinstance(train_res, dict):
            train_res["items"] = [
                outbound_plan["primary"],
                *outbound_plan.get("alternatives", []),
            ]
        if (
            return_plan
            and return_plan.get("primary")
            and isinstance(return_train_res, dict)
        ):
            return_train_res["items"] = [
                return_plan["primary"],
                *return_plan.get("alternatives", []),
            ]

        recommended_itinerary = build_recommended_itinerary(
            outbound=outbound_plan,
            return_trip=return_plan,
            local_transit=local_transit_res,
            std_res=std_res,
            hotel_items=hotel_items,
            weather_res=weather_res,
            needs=needs,
        )

    # 第三阶段：按需组装卡片（纯查天气输出轻量天气卡；境外/未收录纯差标不生成误导卡片）
    card_dump: Optional[dict[str, Any]] = None
    if is_weather_only:
        card = CardItem(
            card_type="weather",
            title=f"{dest_city} 实时天气预报",
            data={
                "city": dest_city,
                "start_date": route.start_date or "",
                "end_date": route.end_date or route.start_date or "",
                "weather": weather_res,
            },
        )
        card_dump = card.model_dump()
    elif needs <= {"standard", "hotel"} and not (std_res and std_res.get("found")) and not hotel_items:
        card_dump = None
    else:
        included_sections = [
            s
            for s in ["standard", "hotel", "train", "transit", "weather"]
            if s in needs or (s == "standard" and need_hotel)
        ]
        card_start_date = (
            route.start_date
            or (train_res.get("travel_date") if isinstance(train_res, dict) else "")
            or ""
        )
        card_end_date = route.end_date or ""
        card = CardItem(
            card_type="trip_plan",
            title=_build_trip_card_title(needs, dest_city, from_city, is_same_city),
            data={
                "view_mode": view_mode,
                "included_sections": included_sections,
                "from_city": from_city,
                "dest_city": dest_city,
                "start_date": card_start_date,
                "end_date": card_end_date,
                "standard": std_info,
                "hotels": hotel_items if need_hotel else None,
                "weather": weather_res if need_weather else None,
                "train": train_res if need_train else None,
                "return_train": return_train_res if has_return else None,
                "local_transit": local_transit_res if need_transit else None,
                "recommended_itinerary": recommended_itinerary,
            },
        )
        card_dump = card.model_dump()

    return {
        "trip_result": {
            "missing_city": False,
            "view_mode": view_mode,
            "trip_needs": needs_list,
            "from_city": from_city,
            "dest_city": dest_city,
            "standard": std_res,
            "hotels": hotels_res,
            "weather": weather_res,
            "train": train_res,
            "return_train": return_train_res,
            "local_transit": local_transit_res,
            "recommended_itinerary": recommended_itinerary,
            "card": card_dump,
        }
    }
