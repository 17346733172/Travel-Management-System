"""合成与防幻觉校验节点：整合多路子单元产出，确保有据可查与极致精简。"""

import json
import logging
from typing import Any
from app.config import get_settings
from app.prompts.templates import SYNTHESIZER_PROMPT
from app.tools.llm_client import get_llm_client

logger = logging.getLogger(__name__)


def _compact_evidence_item(data: dict[str, Any]) -> dict[str, Any]:
    """剥离重复的 card 结构与 None 值，减少无效 token 传入合成模型。"""
    return {k: v for k, v in data.items() if k != "card" and v is not None}


def _compact_leg_for_llm(leg: Any) -> Any:
    """仅保留推荐行程中的首推车次与备选数量，从源头避免模型在正文铺陈多趟车次。"""
    if not isinstance(leg, dict):
        return leg
    alts = leg.get("alternatives") or []
    return {
        k: v
        for k, v in {
            "status": leg.get("status"),
            "travel_date": leg.get("travel_date"),
            "all_sold_out": leg.get("all_sold_out"),
            "primary": leg.get("primary"),
            "reason_tags": leg.get("reason_tags"),
            "alternatives_count": len(alts),
            "note": leg.get("note") or None,
            "policy_hint": leg.get("policy_hint") or None,
        }.items()
        if v is not None
    }


def _compact_trip_evidence(trip: dict[str, Any]) -> dict[str, Any]:
    """当处于推荐行程模式时，剥离原始多趟车次数组，仅传递结构化推荐行程。"""
    if trip.get("view_mode") == "itinerary" and isinstance(
        trip.get("recommended_itinerary"), dict
    ):
        rec = trip["recommended_itinerary"]
        compact_rec = {
            "outbound": _compact_leg_for_llm(rec.get("outbound")),
            "local_transit": rec.get("local_transit"),
            "accommodation": rec.get("accommodation"),
            "return_trip": _compact_leg_for_llm(rec.get("return_trip")),
            "weather": rec.get("weather"),
        }
        return {
            k: v
            for k, v in {
                "missing_city": trip.get("missing_city"),
                "view_mode": "itinerary",
                "trip_needs": trip.get("trip_needs"),
                "from_city": trip.get("from_city"),
                "dest_city": trip.get("dest_city"),
                "standard": trip.get("standard"),
                "recommended_itinerary": {
                    k2: v2 for k2, v2 in compact_rec.items() if v2 is not None
                },
            }.items()
            if v is not None
        }
    return _compact_evidence_item(trip)


def _deterministic_synthesize(state: dict[str, Any]) -> str:
    """未配置大模型 Key 时，基于真实检索/接口返回确定性拼装精简回答。"""
    route = state.get("route")
    intents = list(getattr(route, "intents", []) or [])
    if intents == ["chitchat"]:
        return (
            "您好！我是精智商旅助手。您可以让我帮您：\n"
            "• 查询目的地天气、个人职级差标、协议酒店或 12306 实时高铁车次；\n"
            "• 解答费控报销、北森考勤与制度报错（支持上传截图）；\n"
            "• 一句话智能生成出差/报销预填单据，或查询个人预算与票夹。"
        )

    parts: list[str] = []
    vision = state.get("vision_result")
    if vision and vision.has_image and not vision.vision_available:
        parts.append("• 截图提示：尚未配置视觉模型 Key（VLM_API_KEY / LLM_API_KEY），暂仅基于文字为您检索。")

    qa = state.get("qa_result") or {}
    if qa:
        if qa.get("authoritative_override") and qa.get("faqs"):
            top = qa["faqs"][0]
            ans = top.get("answer") or top.get("content", "")
            parts.append(f"**{top['title']}**\n{ans}")
        elif qa.get("found"):
            if qa.get("faqs"):
                top = qa["faqs"][0]
                ans = top.get("answer") or top.get("content", "")
                parts.append(f"• 权威解答：{ans}")
            elif qa.get("docs"):
                top_doc = qa["docs"][0]
                parts.append(f"• 制度依据（{top_doc['title']}）：{top_doc['content']}")
        else:
            parts.append("• 当前知识库暂未收录该问题，建议联系行政或财务同事进一步确认。")

    trip = state.get("trip_result") or {}
    if trip:
        if trip.get("missing_city"):
            parts.append(trip.get("message", "请补充出差目的地城市。"))
        else:
            needs = set(
                trip.get("trip_needs")
                or ["weather", "standard", "hotel", "train", "transit"]
            )
            dest_city = trip.get("dest_city", "")
            from_city = trip.get("from_city", "")
            weather = trip.get("weather") or {}

            if needs == {"weather"}:
                if weather.get("status") == "ok" and weather.get("casts"):
                    w_lines = [f"**{dest_city} 天气预报**"]
                    for c in weather["casts"][:3]:
                        rain_hint = "（建议带伞）" if "雨" in str(c.get("dayweather", "")) else ""
                        w_lines.append(
                            f"• {c.get('date')}：白天{c.get('dayweather')}，夜间{c.get('nightweather')}，气温 {c.get('nighttemp')}~{c.get('daytemp')}℃{rain_hint}。"
                        )
                    parts.append("\n".join(w_lines))
                else:
                    parts.append(f"• {dest_city}天气说明：{weather.get('reason', '未获取实时天气')}")
            elif trip.get("view_mode") == "itinerary" and isinstance(
                trip.get("recommended_itinerary"), dict
            ):
                rec = trip["recommended_itinerary"]
                std_info = (trip.get("standard") or {}).get("standard")
                outbound = rec.get("outbound") or {}
                return_trip = rec.get("return_trip")
                transit = rec.get("local_transit") or {}
                accom = rec.get("accommodation")
                rec_weather = rec.get("weather") or {}

                if "train" in needs and from_city and outbound.get("status") != "same_city":
                    header = f"**{from_city} → {dest_city} 推荐行程**"
                else:
                    header = f"**{dest_city} 推荐行程**"
                lines = [header]

                def _format_leg_line(label: str, leg: dict[str, Any]) -> str:
                    if leg.get("status") == "same_city":
                        return f"• {label}：同城无需跨城车次。"
                    primary = leg.get("primary")
                    if leg.get("status") == "ok" and isinstance(primary, dict):
                        price_txt = (
                            f"¥{primary['second_price']}"
                            if primary.get("second_price")
                            else "以12306为准"
                        )
                        tags = leg.get("reason_tags") or []
                        tag_txt = f"（{' · '.join(tags)}）" if tags else ""
                        alts = leg.get("alternatives") or []
                        alt_txt = f"；另有 {len(alts)} 趟备选可在下方卡片展开" if alts else ""
                        return (
                            f"• {label}推荐：{primary.get('train_no', '')}"
                            f"（{primary.get('from_station', '')} {primary.get('depart_time', '')} → "
                            f"{primary.get('to_station', '')} {primary.get('arrive_time', '')}，"
                            f"历时 {primary.get('duration', '')}，二等座 {primary.get('second_class', '--')} / {price_txt}）"
                            f"{tag_txt}{alt_txt}。"
                        )
                    return f"• {label}安排：{leg.get('note') or '暂未获取到实时车次，请在 12306 核对'}。"

                if "train" in needs and outbound:
                    lines.append(_format_leg_line("去程", outbound))
                if "transit" in needs and transit.get("status") == "ok":
                    taxi_txt = f"，打车约 ¥{transit['taxi_cost']}" if transit.get("taxi_cost") else ""
                    lines.append(
                        f"• 市内接驳：{transit['from_place']} → {transit['to_place']} 约 {transit['distance_km']}km，驾车约 {transit['duration_min']} 分钟{taxi_txt}。"
                    )
                if std_info:
                    lines.append(
                        f"• 差标基准（{std_info['cityTier']}）：{std_info['trainSeat']} / {std_info['flightClass']}，住宿上限 ¥{std_info['hotelLimit']}/晚，餐补 ¥{std_info['mealAllowance']}/天。"
                    )
                elif ("standard" in needs or "hotel" in needs) and (trip.get("standard") or {}).get("reason"):
                    lines.append(f"• 差标提示：{trip['standard']['reason']}")
                if isinstance(accom, dict):
                    rec_hotel = accom.get("recommended")
                    if isinstance(rec_hotel, dict):
                        lines.append(
                            f"• 推荐住宿：{rec_hotel['hotelName']}（¥{rec_hotel['corpPrice']}/晚，{rec_hotel.get('distanceNote', '')}，合规）。"
                        )
                    elif accom.get("note"):
                        lines.append(f"• 推荐住宿：{accom['note']}")
                if isinstance(return_trip, dict):
                    lines.append(_format_leg_line("返程", return_trip))
                if "weather" in needs:
                    if rec_weather.get("status") == "ok" and rec_weather.get("casts"):
                        c0 = rec_weather["casts"][0]
                        lines.append(
                            f"• 天气实况：{c0.get('date')} 白天{c0.get('dayweather')} {c0.get('daytemp')}℃，夜间{c0.get('nightweather')} {c0.get('nighttemp')}℃。"
                        )
                    elif rec_weather.get("reason"):
                        lines.append(f"• 天气说明：{rec_weather['reason']}")
                parts.append("\n".join(lines))
            else:
                std_info = (trip.get("standard") or {}).get("standard")
                hotels = (trip.get("hotels") or {}).get("items") or []
                train = trip.get("train") or {}
                return_train = trip.get("return_train")
                transit = trip.get("local_transit") or {}

                if "train" in needs and from_city and train.get("status") != "same_city":
                    header = f"**{from_city} → {dest_city} 差旅方案**"
                elif needs <= {"standard", "hotel"}:
                    header = f"**{dest_city} 差标与协议酒店**"
                else:
                    header = f"**{dest_city} 出行参考信息**"
                lines = [header]

                if ("standard" in needs or "hotel" in needs) and std_info:
                    lines.append(
                        f"• 您的差标（{std_info['cityTier']}）：{std_info['trainSeat']} / {std_info['flightClass']}，住宿上限 ¥{std_info['hotelLimit']}/晚，餐补 ¥{std_info['mealAllowance']}/天。"
                    )
                elif ("standard" in needs or "hotel" in needs) and (trip.get("standard") or {}).get("reason"):
                    lines.append(f"• 差标提示：{trip['standard']['reason']}")
                if "hotel" in needs:
                    if hotels:
                        hotel_names = "、".join(f"{h['hotelName']}（¥{h['corpPrice']}）" for h in hotels[:2])
                        lines.append(f"• 协议酒店推荐：{hotel_names}（详情见下方卡片）。")
                    else:
                        lines.append("• 协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·企业商旅」选择。")
                if "weather" in needs:
                    if weather.get("status") == "ok" and weather.get("casts"):
                        c0 = weather["casts"][0]
                        lines.append(
                            f"• 天气实况：{c0.get('date')} 白天{c0.get('dayweather')} {c0.get('daytemp')}℃，夜间{c0.get('nightweather')} {c0.get('nighttemp')}℃。"
                        )
                    else:
                        lines.append(f"• 天气说明：{weather.get('reason', '未获取实时天气')}")
                if "train" in needs:
                    if train.get("status") == "same_city":
                        lines.append(f"• 车次提示：{train.get('reason', '同城无需跨城车次。')}")
                    elif train.get("status") == "ok" and train.get("items"):
                        top_tr = train["items"][0]
                        price_txt = f"¥{top_tr['second_price']}" if top_tr.get("second_price") else "以12306为准"
                        lines.append(
                            f"• 去程高铁：{top_tr['train_no']}（{top_tr['from_station']} {top_tr['depart_time']} → {top_tr['to_station']} {top_tr['arrive_time']}，历时 {top_tr['duration']}，二等座 {top_tr['second_class']} / {price_txt}）。"
                        )
                    elif train:
                        lines.append(f"• 去程提示：{train.get('reason') or train.get('fallback_hint', '')}")
                if isinstance(return_train, dict):
                    if return_train.get("status") == "ok" and return_train.get("items"):
                        top_ret = return_train["items"][0]
                        ret_price = f"¥{top_ret['second_price']}" if top_ret.get("second_price") else "以12306为准"
                        lines.append(
                            f"• 返程高铁：{top_ret['train_no']}（{top_ret['from_station']} {top_ret['depart_time']} → {top_ret['to_station']} {top_ret['arrive_time']}，历时 {top_ret['duration']}，二等座 {top_ret['second_class']} / {ret_price}）。"
                        )
                    else:
                        lines.append(
                            f"• 返程提示：{return_train.get('reason') or return_train.get('fallback_hint', '')}"
                        )
                if "transit" in needs and transit.get("status") == "ok":
                    taxi_txt = f"，预估打车 ¥{transit['taxi_cost']}" if transit.get("taxi_cost") else ""
                    lines.append(
                        f"• 市内接驳：{transit['from_place']} → {transit['to_place']} 约 {transit['distance_km']}km，驾车约 {transit['duration_min']} 分钟{taxi_txt}。"
                    )
                parts.append("\n".join(lines))

    prefill = state.get("prefill_result") or {}
    if prefill.get("prefill"):
        p = prefill["prefill"]
        amt_txt = f"¥{p['amount']}" if p.get("amount") else "待填"
        breakdown_txt = f"（{p['amountBreakdown']}）" if p.get("amountBreakdown") else ""
        parts.append(
            f"• 已为您生成【{p['label']}】预填单据（城市：{p.get('city') or '未指定'}，日期：{p.get('startDate')} ~ {p.get('endDate')}，预估金额：{amt_txt}{breakdown_txt}），请点击下方预填卡片核对后提交。"
        )

    finance = state.get("finance_result") or {}
    if finance.get("summary"):
        s = finance["summary"]
        budgets = s.get("budgets") or []
        inv = s.get("unusedInvoices") or {}
        pending = s.get("pendingDocuments") or []
        b_text = "；".join(
            f"{b['scopeLabel']}可用 ¥{b['remainingAmount']}" for b in budgets
        ) or "暂无当期预算记录"
        parts.append(
            f"• 财务概览（{s.get('period')}）：{b_text}；未报销发票 {inv.get('count', 0)} 张（共 ¥{inv.get('totalAmount', '0.00')}）；在途单据 {len(pending)} 笔。"
        )

    if not parts:
        return "我已就绪。您可以问我报销/费控/北森/12306规范、发送报错截图、查询天气差标或规划出差行程，也可一句话帮您预填单据。"

    return "\n\n".join(parts)


async def synthesizer_node(state: dict[str, Any]) -> dict[str, Any]:
    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": "正在校验依据并整理精简答复..."})

    cards: list[dict[str, Any]] = []
    citations: list[dict[str, Any]] = []

    qa = state.get("qa_result") or {}
    if qa.get("citations"):
        citations.extend(qa["citations"])

    trip = state.get("trip_result") or {}
    if trip.get("card"):
        cards.append(trip["card"])

    prefill = state.get("prefill_result") or {}
    if prefill.get("card"):
        cards.append(prefill["card"])

    finance = state.get("finance_result") or {}
    if finance.get("card"):
        cards.append(finance["card"])

    llm = get_llm_client()
    if llm is None:
        return {
            "final_text": _deterministic_synthesize(state),
            "cards": cards,
            "citations": citations,
            "used_llm": False,
        }

    settings = get_settings()
    user_ctx = state["user_context"]
    route = state.get("route")
    evidence: dict[str, Any] = {
        "user": {
            "name": user_ctx.name,
            "department": user_ctx.department,
            "title": user_ctx.title,
            "role": user_ctx.role,
        },
        "route": {
            "intents": getattr(route, "intents", []),
            "trip_needs": getattr(route, "trip_needs", []),
            "rewritten_query": getattr(route, "rewritten_query", ""),
        },
    }
    vision_res = state.get("vision_result")
    if vision_res and getattr(vision_res, "has_image", False):
        evidence["vision"] = vision_res.model_dump()
    if qa:
        evidence["qa_result"] = _compact_evidence_item(qa)
    if trip:
        evidence["trip_result"] = _compact_trip_evidence(trip)
    if prefill:
        evidence["prefill_result"] = _compact_evidence_item(prefill)
    if finance:
        evidence["finance_result"] = _compact_evidence_item(finance)

    prompt = (
        f"用户问题：{state.get('raw_message')}\n"
        f"核验后的真实证据数据（只能引用以下数据，严禁补充未出现的价格/车次/网址/版本号）：\n"
        f"{json.dumps(evidence, ensure_ascii=False)}"
    )

    try:
        resp = await llm.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": SYNTHESIZER_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.15,
            max_tokens=900,
        )
        text = (resp.choices[0].message.content or "").strip()
        if not text:
            text = _deterministic_synthesize(state)
        return {
            "final_text": text,
            "cards": cards,
            "citations": citations,
            "used_llm": True,
        }
    except Exception as exc:
        logger.warning("synthesizer_node LLM 合成失败，回退确定性合成: %s", exc)
        return {
            "final_text": _deterministic_synthesize(state),
            "cards": cards,
            "citations": citations,
            "used_llm": False,
        }
