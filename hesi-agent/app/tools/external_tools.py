"""外部实时工具适配层：高德天气/POI/打车接驳 + Open-Meteo 16天气象 + 12306 真实余票票价。"""

import asyncio
import json
from datetime import date, datetime, timedelta
from typing import Any, Optional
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

# 基于高德地理编码 API 官方返回 level 枚举的高精度级别集合
HIGH_PRECISION_GEO_LEVELS = {
    "门址",
    "门牌号",
    "兴趣点",
    "热点商圈",
    "住宅区",
    "道路交叉路口",
    "道路",
    "村庄",
    "公交地铁站点",
}

# 主要商旅城市核心高铁枢纽站白名单（避免郊区站如金山北/上海松江因耗时略短而挤出虹桥/主站）
MAIN_HUB_STATIONS: dict[str, set[str]] = {
    "上海": {"上海虹桥", "上海", "上海南"},
    "北京": {"北京南", "北京西", "北京", "北京朝阳", "北京丰台"},
    "广州": {"广州南", "广州东", "广州", "广州白云"},
    "深圳": {"深圳北", "福田", "深圳", "深圳东"},
    "杭州": {"杭州东", "杭州西", "杭州", "杭州南"},
    "武汉": {"武汉", "汉口", "武昌"},
    "成都": {"成都东", "成都南", "成都西"},
    "南京": {"南京南", "南京"},
    "苏州": {"苏州", "苏州北", "苏州园区"},
    "重庆": {"重庆北", "重庆西", "沙坪坝"},
    "西安": {"西安北", "西安"},
    "天津": {"天津西", "天津南", "天津"},
    "长沙": {"长沙南", "长沙"},
    "郑州": {"郑州东", "郑州"},
}


def _parse_iso_date(date_str: str) -> Optional[date]:
    """安全解析 YYYY-MM-DD 格式日期，非法返回 None。"""
    cleaned = (date_str or "").strip()[:10]
    if not cleaned:
        return None
    try:
        return datetime.strptime(cleaned, "%Y-%m-%d").date()
    except ValueError:
        return None


def _resolve_today(today_str: str = "") -> date:
    """统一时间基准，优先采用上下文传入日期，否则取本地当前日期。"""
    return _parse_iso_date(today_str) or datetime.now().date()


def evaluate_date_window(
    target_date: str, max_ahead_days: int, today: Optional[date] = None
) -> tuple[str, Optional[date], Optional[int]]:
    """统一评估目标日期相对当前基准日的时间窗口状态。"""
    parsed = _parse_iso_date(target_date)
    if parsed is None:
        return ("unspecified", None, None)
    base = today or datetime.now().date()
    diff = (parsed - base).days
    if diff < 0:
        return ("past_date", parsed, diff)
    if diff > max_ahead_days:
        return ("out_of_range", parsed, diff)
    return ("in_window", parsed, diff)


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
                if start_date:
                    return {
                        "status": "out_of_range",
                        "city": clean_city,
                        "reason": f"出行日期 {start_date} 超出未来 16 天气象预报窗口（最远至 {times[-1]}）",
                        "fallback_hint": "建议临近出发前 1 周再核查实时天气。",
                        "casts": [],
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
    city: str, start_date: str = "", end_date: str = "", today_str: str = ""
) -> dict[str, Any]:
    """优先使用高德未来4日官方预报，超出4天窗口自动切换 Open-Meteo 16天实况预报。"""
    settings = get_settings()
    clean_city = city.strip().rstrip("市")
    if not clean_city:
        return {"status": "unavailable", "reason": "未指定目标城市"}

    today_date = _resolve_today(today_str)
    parsed_start = _parse_iso_date(start_date)
    parsed_end = _parse_iso_date(end_date)

    # 统一时间窗口门控：过去日期或超出 16 天预报上限直接返回明确状态，不回退无关天气
    need_long_window = False
    if parsed_start is not None:
        eff_end = parsed_end or parsed_start
        if eff_end < today_date:
            date_label = (
                f"{start_date} ~ {end_date}"
                if end_date and end_date != start_date
                else start_date
            )
            return {
                "status": "past_date",
                "city": clean_city,
                "reason": f"行程日期（{date_label}）早于当前日期（{today_date.isoformat()}），无实时天气预报",
                "fallback_hint": "请确认出行日期后再查询实时天气。",
                "casts": [],
            }
        diff_days = (parsed_start - today_date).days
        if diff_days > 15:
            return {
                "status": "out_of_range",
                "city": clean_city,
                "reason": f"出行日期 {start_date} 超出未来 16 天气象预报窗口",
                "fallback_hint": "建议临近出发前 1 周再核查实时天气。",
                "casts": [],
            }
        if diff_days > 3:
            need_long_window = True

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
                        has_date_filter = bool(start_date or end_date)
                        selected_casts = filtered if has_date_filter else forecasts
                        if selected_casts:
                            return {
                                "status": "ok",
                                "source": "高德气象实况预报",
                                "city": clean_city,
                                "adcode": adcode,
                                "location": location,
                                "casts": selected_casts[:4],
                            }
        except Exception:
            pass

    return await _query_open_meteo_weather(clean_city, start_date, end_date)


async def _resolve_amap_location(
    client: httpx.AsyncClient,
    api_key: str,
    clean_city: str,
    query: str,
    prefer_poi: bool = False,
) -> Optional[dict[str, str]]:
    """并行调用高德地理编码与 POI 搜索，按结构化精度等级择优选取坐标。"""
    geo_task = client.get(
        "https://restapi.amap.com/v3/geocode/geo",
        params={"address": query, "city": clean_city, "key": api_key},
    )
    poi_task = client.get(
        "https://restapi.amap.com/v3/place/text",
        params={
            "keywords": query,
            "city": clean_city,
            "citylimit": "true",
            "key": api_key,
        },
    )
    geo_res, poi_res = await asyncio.gather(geo_task, poi_task, return_exceptions=True)

    geo_best: Optional[dict[str, str]] = None
    if not isinstance(geo_res, Exception):
        try:
            geo_json = geo_res.json()
            geocodes = geo_json.get("geocodes") or []
            if geo_json.get("status") == "1" and geocodes:
                g0 = geocodes[0]
                loc = g0.get("location") or ""
                if loc:
                    prov = g0.get("province") or ""
                    fmt = g0.get("formatted_address") or query
                    if prov and fmt.startswith(prov):
                        fmt = fmt[len(prov) :] or fmt
                    geo_best = {
                        "name": fmt,
                        "location": loc,
                        "level": g0.get("level") or "",
                    }
        except Exception:
            geo_best = None

    poi_best: Optional[dict[str, str]] = None
    if not isinstance(poi_res, Exception):
        try:
            poi_json = poi_res.json()
            pois = poi_json.get("pois") or []
            if poi_json.get("status") == "1" and pois:
                p0 = pois[0]
                loc = p0.get("location") or ""
                if loc:
                    poi_best = {
                        "name": p0.get("name") or query,
                        "location": loc,
                        "level": "POI",
                    }
        except Exception:
            poi_best = None

    if prefer_poi:
        return poi_best or geo_best

    if geo_best and geo_best.get("level") in HIGH_PRECISION_GEO_LEVELS:
        return geo_best
    if poi_best:
        return poi_best
    return geo_best


async def query_amap_local_transit(
    city: str, origin_name: str, dest_name: str
) -> dict[str, Any]:
    """调用高德双路定位 + 驾车路径规划，获取真实接驳里程、预计耗时与预估打车费。"""
    settings = get_settings()
    clean_city = city.strip().rstrip("市")
    if not settings.amap_api_key.strip():
        return {"status": "unavailable", "reason": "未配置 AMAP_API_KEY"}
    if not clean_city or not origin_name or not dest_name:
        return {"status": "unavailable", "reason": "缺少起终点信息"}

    try:
        async with httpx.AsyncClient(timeout=7.0, trust_env=False) as client:
            origin_resolved, dest_resolved = await asyncio.gather(
                _resolve_amap_location(
                    client, settings.amap_api_key, clean_city, origin_name, prefer_poi=True
                ),
                _resolve_amap_location(
                    client, settings.amap_api_key, clean_city, dest_name, prefer_poi=False
                ),
            )

            if not origin_resolved or not dest_resolved:
                return {
                    "status": "unavailable",
                    "reason": f"高德未能精确匹配地点：{origin_name} 或 {dest_name}",
                }

            origin_loc = origin_resolved["location"]
            dest_loc = dest_resolved["location"]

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
                "from_place": origin_resolved["name"] or origin_name,
                "to_place": dest_resolved["name"] or dest_name,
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


def _parse_hhmm_minutes(t: str) -> Optional[int]:
    """解析 HH:MM 格式时刻为当天分钟数（0~1439），非法返回 None。"""
    cleaned = (t or "").strip()
    if ":" not in cleaned:
        return None
    try:
        hh_s, mm_s = cleaned.split(":", 1)
        hh, mm = int(hh_s), int(mm_s)
        if 0 <= hh <= 23 and 0 <= mm <= 59:
            return hh * 60 + mm
    except (ValueError, TypeError):
        pass
    return None


def _is_ticket_available(val: Any) -> Optional[bool]:
    """判断席别余票是否可购：有票返回 True，明确无票返回 False，缺失/未知返回 None。"""
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None
    if s == "有":
        return True
    if s.isdigit():
        return int(s) > 0
    if s in ("无", "--", "0"):
        return False
    return None


def _is_overnight_train(depart_time: str, arrive_time: str, duration: str) -> bool:
    """根据发到时刻与历时判断是否为跨夜车次。"""
    dur_min = _duration_to_minutes(duration)
    if dur_min < 9999 and dur_min >= 720:
        return True
    dep_min = _parse_hhmm_minutes(depart_time)
    arr_min = _parse_hhmm_minutes(arrive_time)
    if dep_min is not None and arr_min is not None:
        if arr_min < dep_min:
            return True
        if dur_min < 9999 and (dep_min + dur_min) >= 1440:
            return True
    return False


async def query_train_tickets(
    from_city: str, to_city: str, travel_date: str = "", today_str: str = ""
) -> dict[str, Any]:
    """通过 mcp-server-12306 实时查询官方 12306 车次、余票与票价（含统一时间窗口门控）。"""
    clean_from = from_city.strip().rstrip("市")
    clean_to = to_city.strip().rstrip("市")
    today_date = _resolve_today(today_str)

    raw_date = travel_date.strip()
    if not raw_date:
        target_date = (today_date + timedelta(days=2)).strftime("%Y-%m-%d")
    else:
        win_status, parsed_dt, diff = evaluate_date_window(
            raw_date, max_ahead_days=14, today=today_date
        )
        if win_status == "past_date" and parsed_dt is not None:
            return {
                "status": "past_date",
                "from_city": clean_from,
                "to_city": clean_to,
                "travel_date": parsed_dt.isoformat(),
                "reason": f"出行日期 {parsed_dt.isoformat()} 早于当前日期（{today_date.isoformat()}），无法查询历史实时余票与票价",
                "fallback_hint": "请确认出行日期后重新查询；火车票不支持平台企结，需在 12306 个人购票后凭电子发票报销。",
                "items": [],
            }
        if win_status == "out_of_range" and parsed_dt is not None:
            return {
                "status": "out_of_range",
                "from_city": clean_from,
                "to_city": clean_to,
                "travel_date": parsed_dt.isoformat(),
                "reason": f"出行日期 {parsed_dt.isoformat()} 超出 12306 官方 15 天预售期（距今 {diff} 天），暂未放票",
                "fallback_hint": "可先提交出差申请单，待进入 15 天预售期后通过 12306 APP 个人购票并凭电子发票报销。",
                "items": [],
            }
        if win_status == "unspecified" or parsed_dt is None:
            target_date = (today_date + timedelta(days=2)).strftime("%Y-%m-%d")
        else:
            target_date = parsed_dt.isoformat()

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

        from_hubs = MAIN_HUB_STATIONS.get(clean_from)
        to_hubs = MAIN_HUB_STATIONS.get(clean_to)

        def _sort_key(tr: dict[str, Any]) -> tuple[int, int, int, str]:
            seats = tr.get("seats") or {}
            sec = seats.get("second_class", "")
            has_ticket = 0 if (sec == "有" or (sec.isdigit() and int(sec) > 0)) else 1
            from_pen = 0 if (not from_hubs or tr.get("from_station", "") in from_hubs) else 1
            to_pen = 0 if (not to_hubs or tr.get("to_station", "") in to_hubs) else 1
            return (
                has_ticket,
                from_pen + to_pen,
                _duration_to_minutes(tr.get("duration", "")),
                tr.get("start_time", ""),
            )

        candidates.sort(key=_sort_key)

        # 按 train_no 同车次去重，保留主枢纽站优先、耗时更短的首个上车方案
        seen_train_nos: set[str] = set()
        deduped_candidates: list[dict[str, Any]] = []
        for tr in candidates:
            code = str(tr.get("train_no") or "").strip()
            if code:
                if code in seen_train_nos:
                    continue
                seen_train_nos.add(code)
            deduped_candidates.append(tr)

        unique_total = len(
            {
                str(tr.get("train_no") or "").strip()
                for tr in raw_trains
                if str(tr.get("train_no") or "").strip()
            }
        ) or len(raw_trains)

        items: list[dict[str, Any]] = []
        for tr in deduped_candidates[:6]:
            code = tr.get("train_no", "")
            seats = tr.get("seats") or {}
            prices = price_map.get(code) or {}
            depart_time = tr.get("start_time", "")
            arrive_time = tr.get("arrive_time", "")
            duration = tr.get("duration", "")
            items.append(
                {
                    "train_no": code,
                    "from_station": tr.get("from_station", ""),
                    "to_station": tr.get("to_station", ""),
                    "depart_time": depart_time,
                    "arrive_time": arrive_time,
                    "duration": duration,
                    "duration_min": _duration_to_minutes(duration),
                    "second_class": seats.get("second_class", "--"),
                    "first_class": seats.get("first_class", "--"),
                    "business_class": seats.get("business_class", "--"),
                    "second_price": prices.get("二等座", ""),
                    "first_price": prices.get("一等座", ""),
                    "business_price": prices.get("商务座", ""),
                    "has_second_ticket": bool(
                        _is_ticket_available(seats.get("second_class", ""))
                    ),
                    "is_overnight": _is_overnight_train(
                        depart_time, arrive_time, duration
                    ),
                }
            )

        return {
            "status": "ok",
            "source": "12306 官方实时查询 (MCP)",
            "from_city": clean_from,
            "to_city": clean_to,
            "travel_date": target_date,
            "total_count": unique_total,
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
