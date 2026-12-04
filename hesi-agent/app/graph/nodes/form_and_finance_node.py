"""智能预填单据与个人财务数据查询单元。"""

from datetime import datetime
from typing import Any
from app.schemas import CardItem, RouteDecision, UserContext
from app.tools.hesi_client import hesi_client

TEMPLATE_META = {
    "TRAVEL_EXPENSE": ("PERSONAL", "差旅报销单"),
    "TRAVEL_REQUEST": ("PERSONAL", "差旅申请单"),
    "PERSONAL_LOAN": ("PERSONAL", "个人借款单"),
    "DAILY_EXPENSE": ("PERSONAL", "日常报销单"),
    "PETTY_CASH": ("DEPARTMENT", "备用金申请"),
    "TEAM_BUILDING_EXPENSE": ("DEPARTMENT", "团建报销"),
    "TEAM_BUILDING_REQUEST": ("DEPARTMENT", "团建申请"),
}


async def form_and_finance_node(state: dict[str, Any]) -> dict[str, Any]:
    route: RouteDecision = state["route"]
    user_ctx: UserContext = state["user_context"]
    queue = state.get("status_queue")

    prefill_result: dict[str, Any] = {}
    finance_result: dict[str, Any] = {}

    if "prefill_form" in route.intents:
        if queue is not None:
            await queue.put({"step": "正在提取单据预填字段..."})

        tpl = route.template_type if route.template_type in TEMPLATE_META else "TRAVEL_REQUEST"
        category, label = TEMPLATE_META[tpl]
        today_str = (user_ctx.current_time or datetime.now().strftime("%Y-%m-%d"))[:10]
        start_date = route.start_date or today_str
        end_date = route.end_date or start_date
        try:
            s_dt = datetime.strptime(start_date[:10], "%Y-%m-%d").date()
            e_dt = datetime.strptime(end_date[:10], "%Y-%m-%d").date()
            if e_dt < s_dt:
                end_date = start_date
        except ValueError:
            pass
        city = route.dest_city or ""
        reason = route.reason or state.get("raw_message", "").strip()
        title_parts = [user_ctx.name or "员工", label]
        if city:
            title_parts.append(city)
        title_parts.append(start_date)
        generated_title = " - ".join(title_parts)

        prefill_payload = {
            "templateType": tpl,
            "category": category,
            "label": label,
            "title": generated_title,
            "amount": route.amount or "",
            "city": city,
            "startDate": start_date,
            "endDate": end_date,
            "reason": reason,
        }
        card = CardItem(
            card_type="prefill_document",
            title=f"已为您生成【{label}】预填草稿",
            data=prefill_payload,
        )
        prefill_result = {"prefill": prefill_payload, "card": card.model_dump()}

    if "finance_query" in route.intents:
        if queue is not None:
            await queue.put({"step": "正在查询您的实时预算余量与未报销发票..."})
        try:
            summary = await hesi_client.get_finance_summary(user_ctx.user_id)
            card = CardItem(
                card_type="finance_summary",
                title=f"{user_ctx.name} · 个人预算与票夹概览（{summary.get('period', '')}）",
                data=summary,
            )
            finance_result = {"summary": summary, "card": card.model_dump()}
        except Exception as exc:
            finance_result = {"error": str(exc)}

    return {
        "prefill_result": prefill_result,
        "finance_result": finance_result,
    }
