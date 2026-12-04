"""外部实时工具适配层：高德天气/POI/打车接驳 + Open-Meteo 16天气象 + 12306 真实余票票价。"""

import asyncio
import json
from datetime import datetime, timedelta
from typing import Any
import httpx
from mcp_12306.services.ticket_service import (
    query_ticket_price_validated,
    query_tickets_validated,
    station_service,
)
from app.config import get_settings

_stations_lock = asyncio.Lock()
_stations_loaded = False

WMO_CODE_MAP = {
    0: "晴",
    1: "晴间多云",
    2: "多云",
    3: "阴",
    45: "雾",
    48: "冻雾",
    51: "小毛毛雨",
    53: "毛毛雨",
    55: "浓毛毛雨",
    61: "小雨",
    63: "中雨",
    65: "大雨",
    71: "小雪",
    73: "中雪",
    75: "大雪",
    80: "阵雨",
    81: "强阵雨",
    82: "暴雨",
    95: "雷阵雨",
    96: "雷雨伴冰雹",
    99: "强雷雨",
}


async def _ensure_12306_stations() -> None:
    global _stations_loaded
    if _stations_loaded and station_service.stations:
        return
    async with _stations_lock:
        if not _stations_loaded or not station_service.stations:
            await station_service.load_stations()
            _stations_loaded = True


async def _query_open_meteo_weather(
    clean_city: str, start_date: str = "", end_date: str = ""
) -> dict[str, Any]:
    """调用 Open-Meteo 获取未来 16 天逐日天气与降水概率（免 Key 实时气象数据源）。"""
    try:
        async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
            geo = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": clean_city, "count": 1, "language": "zh"},
            )
            geo_json = geo.json()
            results = geo_json.get("results") or []
            if not results:
                return {"status": "unavailable", "reason": f"未定位到城市 {clean_city} 坐标"}
            lat = results[0]["latitude"]
            lon = results[0]["longitude"]

            w = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
                    "timezone": "Asia/Shanghai",
                    "forecast_days": 16,
                },
            )
            daily = w.json().get("daily") or {}
            times = daily.get("time") or []
            tmax = daily.get("temperature_2m_max") or []
            tmin = daily.get("temperature_2m_min") or []
            probs = daily.get("precipitation_probability_max") or []
            codes = daily.get("weather_code") or []

            casts: list[dict[str, Any]] = []
            for i, dt_str in enumerate(times):
                if start_date and dt_str < start_date:
                    continue
                if end_date and dt_str > end_date:
                    continue
                code = codes[i] if i < len(codes) else 0
                desc = WMO_CODE_MAP.get(code, "多云")
                casts.append(
                    {
                        "date": dt_str,
                        "dayweather": desc,
                        "nightweather": desc,
                        "daytemp": str(round(tmax[i])) if i < len(tmax) and tmax[i] is not None else "--",
                        "nighttemp": str(round(tmin[i])) if i < len(tmin) and tmin[i] is not None else "--",
                        "rain_prob": probs[i] if i < len(probs) and probs[i] is not None else 0,
                    }
                )

            if not casts and times:
                # 若日期超范围先判断
                if start_date and start_date > times[-1]:
                    return {
                        "status": "out_of_range",
                        "reason": f"出行日期 {start_date} 超出未来 16 天气象预报窗口（最远至 {times[-1]}）",
                        "fallback_hint": "建议临近出发前 1 周再核查实时天气。",
                    }
                for i in range(min(4, len(times))):
                    code = codes[i] if i < len(codes) else 0
                    desc = WMO_CODE_MAP.get(code, "多云")
                    casts.append(
                        {
                            "date": times[i],
                            "dayweather": desc,
                            "nightweather": desc,
                            "daytemp": str(round(tmax[i])) if i < len(tmax) else "--",
                            "nighttemp": str(round(tmin[i])) if i < len(tmin) else "--",
                            "rain_prob": probs[i] if i < len(probs) else 0,
                        }
                    )

            return {
                "status": "ok",
                "source": "Open-Meteo 实时气象",
                "city": clean_city,
                "casts": casts[:5],
            }
    except Exception as exc:
        return {
            "status": "unavailable",
            "reason": f"天气接口请求异常：{exc}",
            "fallback_hint": "出行前请通过手机天气确认温差与降雨。",
        }


async def query_amap_geo_and_weather(
    city: str, start_date: str = "", end_date: str = ""
) -> dict[str, Any]:
    """优先使用高德未来4日官方预报，超出4天窗口自动切换 Open-Meteo 16天实况预报。"""
    settings = get_settings()
    clean_city = city.strip().rstrip("市")
    if not clean_city:
        return {"status": "unavailable", "reason": "未指定目标城市"}

    # 判断目标日期距今是否超过高德 4 天窗口
    need_long_window = False
    if start_date:
        try:
            dt = datetime.strptime(start_date, "%Y-%m-%d").date()
            diff_days = (dt - datetime.now().date()).days
            if diff_days > 3:
                need_long_window = True
        except ValueError:
            pass

    if settings.amap_api_key.strip() and not need_long_window:
        try:
            async with httpx.AsyncClient(timeout=6.0, trust_env=False) as client:
                geo_resp = await client.get(
                    "https://restapi.amap.com/v3/geocode/geo",
                    params={"address": clean_city, "key": settings.amap_api_key},
                )
                geo_data = geo_resp.json()
                geocodes = geo_data.get("geocodes") or []
                if geo_data.get("status") == "1" and geocodes:
                    adcode = geocodes[0].get("adcode", "")
                    location = geocodes[0].get("location", "")
                    weather_resp = await client.get(
                        "https://restapi.amap.com/v3/weather/weatherInfo",
                        params={
                            "city": adcode,
                            "key": settings.amap_api_key,
                            "extensions": "all",
                        },
                    )
                    weather_data = weather_resp.json()
                    forecasts = (weather_data.get("forecasts") or [{}])[0].get("casts") or []
                    if forecasts:
                        filtered = [
                            {
                                "date": c.get("date", ""),
                                "dayweather": c.get("dayweather", ""),
                                "nightweather": c.get("nightweather", ""),
                                "daytemp": str(c.get("daytemp", "")),
                                "nighttemp": str(c.get("nighttemp", "")),
                            }
                            for c in forecasts
                            if (not start_date or c.get("date", "") >= start_date)
                            and (not end_date or c.get("date", "") <= end_date)
                        ]
                        return {
                            "status": "ok",
                            "source": "高德气象实况预报",
                            "city": clean_city,
                            "adcode": adcode,
                            "location": location,
                            "casts": (filtered or forecasts)[:4],
                        }
        except Exception:
            pass

    return await _query_open_meteo_weather(clean_city, start_date, end_date)


async def query_amap_local_transit(
    city: str, origin_name: str, dest_name: str
) -> dict[str, Any]:
    """调用高德 POI 搜索 + 驾车路径规划，获取真实接驳里程、预计耗时与预估打车费。"""
    settings = get_settings()
    clean_city = city.strip().rstrip("市")
    if not settings.amap_api_key.strip():
        return {"status": "unavailable", "reason": "未配置 AMAP_API_KEY"}
    if not clean_city or not origin_name or not dest_name:
        return {"status": "unavailable", "reason": "缺少起终点信息"}

    try:
        async with httpx.AsyncClient(timeout=7.0, trust_env=False) as client:
            p1_task = client.get(
                "https://restapi.amap.com/v3/place/text",
                params={
                    "keywords": origin_name,
                    "city": clean_city,
                    "citylimit": "true",
                    "key": settings.amap_api_key,
                },
            )
            p2_task = client.get(
                "https://restapi.amap.com/v3/place/text",
                params={
                    "keywords": dest_name,
                    "city": clean_city,
                    "citylimit": "true",
                    "key": settings.amap_api_key,
                },
            )
            p1_resp, p2_resp = await asyncio.gather(p1_task, p2_task)
            p1_pois = (p1_resp.json().get("pois") or [])
            p2_pois = (p2_resp.json().get("pois") or [])

            if not p1_pois or not p2_pois:
                return {
                    "status": "unavailable",
                    "reason": f"高德未能精确匹配地点：{origin_name} 或 {dest_name}",
                }

            origin_poi = p1_pois[0]
            dest_poi = p2_pois[0]
            origin_loc = origin_poi.get("location", "")
            dest_loc = dest_poi.get("location", "")

            drive_resp = await client.get(
                "https://restapi.amap.com/v3/direction/driving",
                params={
                    "origin": origin_loc,
                    "destination": dest_loc,
                    "extensions": "all",
                    "key": settings.amap_api_key,
                },
            )
            drive_json = drive_resp.json()
            if drive_json.get("status") != "1":
                return {
                    "status": "unavailable",
                    "reason": f"高德路径规划失败：{drive_json.get('info', '')}",
                }
            route = drive_json.get("route") or {}
            path0 = (route.get("paths") or [{}])[0]
            dist_m = float(path0.get("distance") or 0)
            dur_s = float(path0.get("duration") or 0)
            taxi_cost = str(route.get("taxi_cost") or "")

            return {
                "status": "ok",
                "source": "高德地图路径规划",
                "from_place": origin_poi.get("name") or origin_name,
                "to_place": dest_poi.get("name") or dest_name,
                "distance_km": round(dist_m / 1000, 1),
                "duration_min": max(1, round(dur_s / 60)),
                "taxi_cost": taxi_cost,
            }
    except Exception as exc:
        return {"status": "unavailable", "reason": f"高德接驳查询异常：{exc}"}


def _duration_to_minutes(dur: str) -> int:
    try:
        hh, mm = dur.split(":")
        return int(hh) * 60 + int(mm)
    except Exception:
        return 9999


async def query_train_tickets(
    from_city: str, to_city: str, travel_date: str = ""
) -> dict[str, Any]:
    """通过 mcp-server-12306 实时查询官方 12306 车次、余票与票价。"""
    clean_from = from_city.strip().rstrip("市")
    clean_to = to_city.strip().rstrip("市")
    target_date = travel_date.strip()
    if not target_date:
        target_date = (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d")

    # 检查是否超过 12306 官方 15 天预售期
    try:
        dt = datetime.strptime(target_date, "%Y-%m-%d").date()
        diff = (dt - datetime.now().date()).days
        if diff < 0:
            target_date = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d")
        elif diff > 14:
            return {
                "status": "out_of_range",
                "from_city": clean_from,
                "to_city": clean_to,
                "travel_date": target_date,
                "reason": f"出行日期 {target_date} 超出 12306 官方 15 天预售期（距今 {diff} 天），暂未放票",
                "fallback_hint": "可先提交出差申请单，待进入 15 天预售期后通过 12306 APP 个人购票并凭电子发票报销。",
                "items": [],
            }
    except ValueError:
        target_date = (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%d")

    try:
        await _ensure_12306_stations()
        t_task = query_tickets_validated(
            {"from_station": clean_from, "to_station": clean_to, "train_date": target_date}
        )
        p_task = query_ticket_price_validated(
            {"from_station": clean_from, "to_station": clean_to, "train_date": target_date}
        )
        t_res, p_res = await asyncio.gather(t_task, p_task, return_exceptions=True)

        if isinstance(t_res, Exception):
            return {
                "status": "unavailable",
                "travel_date": target_date,
                "reason": f"12306 查询超时或受限：{t_res}",
                "fallback_hint": "请直接通过 12306 官方 APP 查余票，火车票支持个人购票后凭电子发票报销。",
                "items": [],
            }

        t_json = json.loads(t_res[0]["text"])
        if not t_json.get("success"):
            return {
                "status": "unavailable",
                "travel_date": target_date,
                "reason": t_json.get("error") or "12306 暂未查到直达车次",
                "fallback_hint": "请确认城市间直达/换乘车次，火车票需在 12306 个人购买后报销。",
                "items": [],
            }

        price_map: dict[str, dict[str, str]] = {}
        if not isinstance(p_res, Exception):
            try:
                p_json = json.loads(p_res[0]["text"])
                for p_item in p_json.get("data") or []:
                    code = p_item.get("train_code") or ""
                    if code:
                        price_map[code] = p_item.get("prices") or {}
            except Exception:
                pass

        raw_trains = t_json.get("trains") or []
        # 优先筛选 G/D/C 动车高铁，且二等座有票或数值余票排前面，按历时升序取前 5 趟
        gd_trains = [tr for tr in raw_trains if tr.get("train_no", "").startswith(("G", "D", "C"))]
        candidates = gd_trains or raw_trains

        def _sort_key(tr: dict[str, Any]) -> tuple[int, int, str]:
            seats = tr.get("seats") or {}
            sec = seats.get("second_class", "")
            has_ticket = 0 if (sec == "有" or (sec.isdigit() and int(sec) > 0)) else 1
            return (has_ticket, _duration_to_minutes(tr.get("duration", "")), tr.get("start_time", ""))

        candidates.sort(key=_sort_key)

        items: list[dict[str, Any]] = []
        for tr in candidates[:5]:
            code = tr.get("train_no", "")
            seats = tr.get("seats") or {}
            prices = price_map.get(code) or {}
            items.append(
                {
                    "train_no": code,
                    "from_station": tr.get("from_station", ""),
                    "to_station": tr.get("to_station", ""),
                    "depart_time": tr.get("start_time", ""),
                    "arrive_time": tr.get("arrive_time", ""),
                    "duration": tr.get("duration", ""),
                    "second_class": seats.get("second_class", "--"),
                    "first_class": seats.get("first_class", "--"),
                    "second_price": prices.get("二等座", ""),
                    "first_price": prices.get("一等座", ""),
                }
            )

        return {
            "status": "ok",
            "source": "12306 官方实时查询 (MCP)",
            "from_city": clean_from,
            "to_city": clean_to,
            "travel_date": target_date,
            "total_count": len(raw_trains),
            "items": items,
            "policy_hint": "火车票不支持商旅平台直接企结，请先提交《差旅申请单》，再前往 12306 个人购票后凭电子发票报销。",
        }
    except Exception as exc:
        return {
            "status": "unavailable",
            "travel_date": target_date,
            "reason": f"12306 MCP 查询异常：{exc}",
            "fallback_hint": "请直接通过 12306 官方 APP 实时查询并个人购票报销。",
            "items": [],
        }
