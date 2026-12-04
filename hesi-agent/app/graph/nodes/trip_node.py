"""行程规划单元：按 route.trip_needs 按需查询差标、协议酒店、12306 实时车次票价、高德市内接驳与实时天气。"""

import asyncio
from typing import Any, Optional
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

    # 第二阶段：按需查询协议酒店与市内接驳
    hotel_limit = None
    if std_res and std_res.get("found") and std_res.get("standard"):
        try:
            hotel_limit = float(std_res["standard"]["hotelLimit"])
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

    if need_hotel:
        try:
            hotels_res = await hesi_client.get_corp_hotels(dest_city, max_price=hotel_limit)
        except Exception as exc:
            hotels_res = {"city": dest_city, "count": 0, "items": [], "error": str(exc)}
        hotel_items = hotels_res.get("items") or []

    if need_transit:
        train_items = (train_res or {}).get("items") or []
        return_train_items = (return_train_res or {}).get("items") or []

        # 确定高德市内接驳起点（去程到达站 -> 返程始发站 -> 城市主站）
        if train_items and train_items[0].get("to_station"):
            station_origin = f"{train_items[0]['to_station']}站"
        elif return_train_items and return_train_items[0].get("from_station"):
            station_origin = f"{return_train_items[0]['from_station']}站"
        else:
            station_origin = f"{dest_city}站"

        raw_dest_target = route.dest_address.strip() if route.dest_address else ""
        fallback_target = (
            f"{dest_city}{hotel_items[0].get('area', '').split('/')[0]}"
            if hotel_items
            else dest_city
        )

        if raw_dest_target:
            local_transit_res = await query_amap_local_transit(
                dest_city, station_origin, raw_dest_target
            )
            if local_transit_res.get("status") != "ok" and fallback_target != raw_dest_target:
                local_transit_res = await query_amap_local_transit(
                    dest_city, station_origin, fallback_target
                )
        else:
            local_transit_res = await query_amap_local_transit(
                dest_city, station_origin, fallback_target
            )

    # 第三阶段：按需组装卡片（纯查天气输出轻量天气卡，其余输出按需裁剪的 trip_plan 卡）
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
                "included_sections": included_sections,
                "from_city": from_city,
                "dest_city": dest_city,
                "start_date": card_start_date,
                "end_date": card_end_date,
                "standard": std_res.get("standard") if (std_res and std_res.get("found")) else None,
                "hotels": hotel_items if need_hotel else None,
                "weather": weather_res if need_weather else None,
                "train": train_res if need_train else None,
                "return_train": return_train_res if has_return else None,
                "local_transit": local_transit_res if need_transit else None,
            },
        )

    return {
        "trip_result": {
            "missing_city": False,
            "trip_needs": needs_list,
            "from_city": from_city,
            "dest_city": dest_city,
            "standard": std_res,
            "hotels": hotels_res,
            "weather": weather_res,
            "train": train_res,
            "return_train": return_train_res,
            "local_transit": local_transit_res,
            "card": card.model_dump(),
        }
    }
