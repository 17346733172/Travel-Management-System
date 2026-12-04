"""合成与防幻觉校验节点：整合多路子单元产出，确保有据可查与极致精简。"""

import json
from typing import Any
from app.config import get_settings
from app.prompts.templates import SYNTHESIZER_PROMPT
from app.tools.llm_client import get_llm_client


def _deterministic_synthesize(state: dict[str, Any]) -> str:
    """未配置大模型 Key 时，基于真实检索/接口返回确定性拼装精简回答。"""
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
            std_info = (trip.get("standard") or {}).get("standard")
            hotels = (trip.get("hotels") or {}).get("items") or []
            weather = trip.get("weather") or {}
            train = trip.get("train") or {}
            lines = [f"**{trip.get('from_city')} → {trip.get('dest_city')} 差旅方案**"]
            if std_info:
                lines.append(
                    f"• 您的差标（{std_info['cityTier']}）：{std_info['trainSeat']} / {std_info['flightClass']}，住宿上限 ¥{std_info['hotelLimit']}/晚，餐补 ¥{std_info['mealAllowance']}/天。"
                )
            if hotels:
                hotel_names = "、".join(f"{h['hotelName']}（¥{h['corpPrice']}）" for h in hotels[:2])
                lines.append(f"• 协议酒店推荐：{hotel_names}（详情见下方卡片）。")
            else:
                lines.append("• 协议酒店库暂未查到该城市直连协议酒店，请按差标在「订购·合思商旅」选择。")
            if weather.get("status") == "ok" and weather.get("casts"):
                c0 = weather["casts"][0]
                lines.append(
                    f"• 天气实况：{c0.get('date')} 白天{c0.get('dayweather')} {c0.get('daytemp')}℃，夜间{c0.get('nightweather')} {c0.get('nighttemp')}℃。"
                )
            else:
                lines.append(f"• 天气说明：{weather.get('reason', '未获取实时天气')}，{weather.get('fallback_hint', '')}".rstrip("，"))
            if train.get("status") == "ok" and train.get("items"):
                top_tr = train["items"][0]
                price_txt = f"¥{top_tr['second_price']}" if top_tr.get("second_price") else "以12306为准"
                lines.append(
                    f"• 推荐高铁：{top_tr['train_no']}（{top_tr['from_station']} {top_tr['depart_time']} → {top_tr['to_station']} {top_tr['arrive_time']}，历时 {top_tr['duration']}，二等座 {top_tr['second_class']} / {price_txt}）。"
                )
            elif train.get("status") != "ok":
                lines.append(f"• 交通提示：{train.get('fallback_hint', train.get('reason', ''))}")
            transit = trip.get("local_transit") or {}
            if transit.get("status") == "ok":
                taxi_txt = f"，预估打车 ¥{transit['taxi_cost']}" if transit.get("taxi_cost") else ""
                lines.append(
                    f"• 市内接驳：{transit['from_place']} → {transit['to_place']} 约 {transit['distance_km']}km，驾车约 {transit['duration_min']} 分钟{taxi_txt}。"
                )
            parts.append("\n".join(lines))

    prefill = state.get("prefill_result") or {}
    if prefill.get("prefill"):
        p = prefill["prefill"]
        parts.append(
            f"• 已为您生成【{p['label']}】预填单据（城市：{p.get('city') or '未指定'}，日期：{p.get('startDate')} ~ {p.get('endDate')}，金额：{p.get('amount') or '待填'}），点击下方卡片即可一键带入表单。"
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
        return "我已就绪。您可以问我报销/合思/北森/12306规范、发送报错截图、规划出差行程，或一句话帮您预填单据。"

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
    evidence = {
        "user": {
            "name": user_ctx.name,
            "department": user_ctx.department,
            "title": user_ctx.title,
            "role": user_ctx.role,
        },
        "vision": state.get("vision_result").model_dump() if state.get("vision_result") else {},
        "qa_result": qa,
        "trip_result": trip,
        "prefill_result": prefill,
        "finance_result": finance,
    }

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
            max_tokens=700,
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
    except Exception:
        return {
            "final_text": _deterministic_synthesize(state),
            "cards": cards,
            "citations": citations,
            "used_llm": False,
        }
