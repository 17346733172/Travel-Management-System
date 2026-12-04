"""行程规划单元：并行查询真实差标、协议酒店、12306 实时车次票价、高德市内接驳与实时天气。"""

import asyncio
from typing import Any
from app.schemas import CardItem, RouteDecision, UserContext
from app.tools.external_tools import (
    query_amap_geo_and_weather,
    query_amap_local_transit,
    query_train_tickets,
)
from app.tools.hesi_client import hesi_client


async def trip_plan_node(state: dict[str, Any]) -> dict[str, Any]:
    route: RouteDecision = state["route"]
    if "trip_plan" not in route.intents:
        return {"trip_result": {}}

    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": "正在并行查询职级差标、12306 实时车次与高德天气..."})

    user_ctx: UserContext = state["user_context"]
    dest_city = route.dest_city or ""
    from_city = route.from_city or user_ctx.base_city or "上海"

    if not dest_city:
        return {
            "trip_result": {
                "missing_city": True,
                "message": "请告知具体出差目的地城市（如：武汉、上海、东莞），我即可按您的差标匹配真实车次、协议酒店与天气。",
            }
        }

    # 第一阶段并行：差标 + 实时天气 + 12306 实时车次票价
    std_task = hesi_client.get_travel_standard(user_ctx.user_id, dest_city)
    weather_task = query_amap_geo_and_weather(dest_city, route.start_date, route.end_date)
    train_task = query_train_tickets(from_city, dest_city, route.start_date)

    std_res, weather_res, train_res = await asyncio.gather(
        std_task, weather_task, train_task, return_exceptions=True
    )

    if isinstance(std_res, Exception):
        std_res = {"found": False, "error": str(std_res)}
    if isinstance(weather_res, Exception):
        weather_res = {"status": "unavailable", "reason": str(weather_res)}
    if isinstance(train_res, Exception):
        train_res = {"status": "unavailable", "reason": str(train_res), "items": []}

    hotel_limit = None
    if std_res.get("found") and std_res.get("standard"):
        try:
            hotel_limit = float(std_res["standard"]["hotelLimit"])
        except Exception:
            hotel_limit = None

    if queue is not None:
        await queue.put({"step": "正在匹配协议酒店与计算高德市内打车接驳..."})

    try:
        hotels_res = await hesi_client.get_corp_hotels(dest_city, max_price=hotel_limit)
    except Exception as exc:
        hotels_res = {"city": dest_city, "count": 0, "items": [], "error": str(exc)}

    hotel_items = hotels_res.get("items") or []
    train_items = train_res.get("items") or []

    # 确定高德市内接驳起终点（优先采用首趟推荐车次到达站 -> 用户具体目的地或推荐协议酒店区域）
    station_origin = (
        f"{train_items[0]['to_station']}站"
        if train_items and train_items[0].get("to_station")
        else f"{dest_city}站"
    )
    dest_target = route.dest_address.strip() if route.dest_address else ""
    if not dest_target or dest_target == f"{dest_city}工厂":
        # 如果只说了“武汉工厂”这类内部简称，优先用推荐协议酒店所在商圈或城市中心辅助定位，同时保留展示
        if hotel_items:
            dest_target = f"{dest_city}{hotel_items[0].get('area', '').split('/')[0]}"
        else:
            dest_target = dest_city

    local_transit_res = await query_amap_local_transit(dest_city, station_origin, dest_target)

    card = CardItem(
        card_type="trip_plan",
        title=f"{from_city} → {dest_city} 差旅合规方案",
        data={
            "from_city": from_city,
            "dest_city": dest_city,
            "start_date": route.start_date or train_res.get("travel_date") or "待定",
            "end_date": route.end_date or "待定",
            "standard": std_res.get("standard") if std_res.get("found") else None,
            "hotels": hotel_items,
            "weather": weather_res,
            "train": train_res,
            "local_transit": local_transit_res,
        },
    )

    return {
        "trip_result": {
            "missing_city": False,
            "from_city": from_city,
            "dest_city": dest_city,
            "standard": std_res,
            "hotels": hotels_res,
            "weather": weather_res,
            "train": train_res,
            "local_transit": local_transit_res,
            "card": card.model_dump(),
        }
    }
