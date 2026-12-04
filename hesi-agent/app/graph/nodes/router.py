"""意图路由与槽位抽取节点：支持 LLM JSON Mode 及无 Key 确定性规则回退。"""

import json
import re
from datetime import datetime, timedelta
from typing import Any
from app.config import get_settings
from app.prompts.templates import ROUTER_PROMPT
from app.schemas import RouteDecision, UserContext, VisionExtractResult
from app.tools.llm_client import get_llm_client

KNOWN_CITIES = [
    "上海", "北京", "武汉", "东莞", "深圳", "广州", "杭州", "成都",
    "苏州", "南京", "重庆", "西安", "天津", "合肥", "长沙", "郑州",
]


def _extract_date_range(text: str, base_date_str: str) -> tuple[str, str]:
    try:
        base_dt = datetime.strptime(base_date_str[:10], "%Y-%m-%d").date()
    except Exception:
        base_dt = datetime.now().date()

    # 匹配显式 YYYY-MM-DD 或 M月D日
    iso_dates = re.findall(r"(20\d{2}-\d{1,2}-\d{1,2})", text)
    if len(iso_dates) >= 2:
        return iso_dates[0], iso_dates[1]
    if len(iso_dates) == 1:
        days_match = re.search(r"(\d+)\s*天", text)
        days = int(days_match.group(1)) if days_match else 2
        start = datetime.strptime(iso_dates[0], "%Y-%m-%d").date()
        return start.isoformat(), (start + timedelta(days=max(1, days - 1))).isoformat()

    cn_dates = re.findall(r"(\d{1,2})月(\d{1,2})[日号]?", text)
    if cn_dates:
        parsed_dates = []
        for m_str, d_str in cn_dates[:2]:
            month, day = int(m_str), int(d_str)
            try:
                candidate = base_dt.replace(month=month, day=day)
                parsed_dates.append(candidate)
            except ValueError:
                pass
        if len(parsed_dates) >= 2:
            return parsed_dates[0].isoformat(), parsed_dates[1].isoformat()
        if len(parsed_dates) == 1:
            days_match = re.search(r"(\d+)\s*天", text)
            days = int(days_match.group(1)) if days_match else 2
            s = parsed_dates[0]
            return s.isoformat(), (s + timedelta(days=max(1, days - 1))).isoformat()

    # 匹配“明天 / 后天 / 下周X”
    start_dt = None
    if "明天" in text:
        start_dt = base_dt + timedelta(days=1)
    elif "后天" in text:
        start_dt = base_dt + timedelta(days=2)
    else:
        week_map = {"一": 0, "二": 1, "三": 2, "四": 3, "五": 4, "六": 5, "日": 6, "天": 6}
        m_week = re.search(r"下周([一二三四五六日天])", text)
        if m_week:
            target_wd = week_map[m_week.group(1)]
            days_ahead = (7 - base_dt.weekday()) + target_wd
            start_dt = base_dt + timedelta(days=days_ahead)

    if start_dt:
        days_match = re.search(r"(\d+)\s*天", text)
        days = int(days_match.group(1)) if days_match else 2
        end_dt = start_dt + timedelta(days=max(1, days - 1))
        return start_dt.isoformat(), end_dt.isoformat()

    return "", ""


def _rule_based_route(
    text: str, user_ctx: UserContext, vision: VisionExtractResult
) -> RouteDecision:
    intents: list[Any] = []
    lower = text.lower()

    has_trip_kw = any(
        k in lower
        for k in ["出差方案", "行程", "路线", "怎么去", "天气", "差标", "协议酒店", "住哪", "出行方案", "高铁", "飞机"]
    )
    has_qa_kw = any(
        k in lower
        for k in [
            "怎么", "如何", "为什么", "啥情况", "报错", "不能填", "不可为空", "标题",
            "北森", "考勤", "支付宝", "企业支付", "火车票", "12306", "规范", "制度",
            "流程", "合思", "协议价", "可以吗", "需要吗", "什么意思",
        ]
    ) or vision.has_image

    explicit_create = any(k in lower for k in ["帮我填", "帮我生成", "帮我建", "我要发起", "发起一个", "新建一个", "生成出差"])
    is_troubleshoot = any(k in lower for k in ["怎么办", "啥情况", "为什么", "报错", "不可为空", "不能填"])

    has_prefill_kw = explicit_create or (
        not is_troubleshoot
        and any(k in lower for k in ["填单", "帮我填", "发起", "新建", "生成"])
        and any(k in lower for k in ["申请单", "报销单", "借款单", "备用金", "团建", "预算", "元"])
    )
    # 典型一句话智能填单句式（如“下周三去上海调研2天预算2000”）
    if not is_troubleshoot and re.search(r"(去|前往).{1,8}(\d+\s*天|预算|\d+元)", text):
        has_prefill_kw = True

    has_finance_kw = any(
        k in lower
        for k in ["预算", "发票", "票夹", "报销进度", "待审批", "待支付", "我的单据"]
    ) and not any(k in lower for k in ["差旅报销单怎么", "发票规范", "开票要求"])

    if has_qa_kw:
        intents.append("policy_qa")
    if has_trip_kw:
        intents.append("trip_plan")
    if has_prefill_kw:
        intents.append("prefill_form")
    if has_finance_kw and "prefill_form" not in intents:
        intents.append("finance_query")

    if not intents:
        intents = ["policy_qa"]

    # 提取出发地与目的地城市
    from_city = user_ctx.base_city or "上海"
    dest_city = ""
    m_from_to = re.search(r"从?([\u4e00-\u9fa5]{2,4})(?:出发)?(?:去|到|前往)([\u4e00-\u9fa5]{2,4})", text)
    if m_from_to:
        cand_from, cand_to = m_from_to.group(1), m_from_to.group(2)
        for c in KNOWN_CITIES:
            if c in cand_from:
                from_city = c
            if c in cand_to:
                dest_city = c
    if not dest_city:
        for c in KNOWN_CITIES:
            if c in text and c != from_city:
                dest_city = c
                break
        if not dest_city:
            for c in KNOWN_CITIES:
                if c in text:
                    dest_city = c
                    break

    start_date, end_date = _extract_date_range(text, user_ctx.current_time)

    # 提取金额（必须具备明确前缀或金额单位，避免把“2天”误识为金额）
    amount = ""
    m_amt = re.search(r"(?:预算|金额|大约|约|¥)\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:元|块)", text)
    if m_amt:
        val = m_amt.group(1) or m_amt.group(2)
        if val and not (val.startswith("202") and len(val) == 4):
            amount = f"{float(val):.2f}"

    # 识别单据模板类型
    template_type = "TRAVEL_REQUEST"
    if "差旅报销" in text:
        template_type = "TRAVEL_EXPENSE"
    elif "日常报销" in text or "打车" in text or "餐饮" in text:
        template_type = "DAILY_EXPENSE"
    elif "借款" in text:
        template_type = "PERSONAL_LOAN"
    elif "备用金" in text:
        template_type = "PETTY_CASH"
    elif "团建报销" in text:
        template_type = "TEAM_BUILDING_EXPENSE"
    elif "团建" in text:
        template_type = "TEAM_BUILDING_REQUEST"

    # 系统标签
    system_tag = None
    if vision.system and vision.system != "未知":
        system_tag = vision.system
    elif "北森" in text or "考勤" in text:
        system_tag = "北森"
    elif "12306" in text or "火车票" in text:
        system_tag = "12306"
    elif "合思" in text or "标题" in text:
        system_tag = "合思"

    reason = ""
    m_reason = re.search(r"(?:去|到|前往)[^\s，,。]{2,8}([^\d，,。]{2,15})", text)
    if m_reason:
        cand = m_reason.group(1).strip("的了去")
        if cand and cand not in ["出差", "预算", "行程"]:
            reason = cand
    if not reason and "调研" in text:
        reason = "客户现场调研"
    elif not reason and "拜访" in text:
        reason = "客户拜访"
    elif not reason and "驻厂" in text or "工厂" in text:
        reason = "工厂现场支持"

    dest_address = ""
    if dest_city:
        m_addr = re.search(rf"({re.escape(dest_city)}[^\s，,。出差]{{1,10}})", text)
        if m_addr:
            cand_addr = m_addr.group(1)
            if cand_addr != dest_city and not any(x in cand_addr for x in ["出差", "协议", "差标", "的"]):
                dest_address = cand_addr

    return RouteDecision(
        intents=intents,
        rewritten_query=text,
        system_tag=system_tag,
        from_city=from_city,
        dest_city=dest_city,
        dest_address=dest_address,
        start_date=start_date,
        end_date=end_date,
        reason=reason,
        amount=amount,
        template_type=template_type,
    )


async def router_node(state: dict[str, Any]) -> dict[str, Any]:
    queue = state.get("status_queue")
    if queue is not None:
        await queue.put({"step": "正在分析问题意图与关键参数..."})

    text = state.get("normalized_query") or state.get("raw_message") or ""
    user_ctx: UserContext = state["user_context"]
    vision: VisionExtractResult = state.get("vision_result") or VisionExtractResult()

    llm = get_llm_client()
    if llm is None:
        return {"route": _rule_based_route(text, user_ctx, vision)}

    settings = get_settings()
    history_snippet = "\n".join(
        f"{m['role']}: {m['content']}" for m in (state.get("history") or [])[-4:]
    )
    user_prompt = (
        f"当前时间：{user_ctx.current_time}\n"
        f"当前用户：{user_ctx.name}（部门：{user_ctx.department}，岗位：{user_ctx.title}，角色：{user_ctx.role}，常驻地：{user_ctx.base_city}）\n"
        f"近期历史对话：\n{history_snippet or '无'}\n"
        f"截图识别结果：{vision.model_dump_json()}\n"
        f"本次输入：{text}"
    )

    try:
        resp = await llm.chat.completions.create(
            model=settings.llm_model,
            messages=[
                {"role": "system", "content": ROUTER_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.0,
            response_format={"type": "json_object"},
        )
        raw_json = resp.choices[0].message.content or "{}"
        parsed = json.loads(raw_json)
        valid_intents = [
            i for i in (parsed.get("intents") or [])
            if i in {"policy_qa", "trip_plan", "prefill_form", "finance_query"}
        ]
        decision = RouteDecision(
            intents=valid_intents or ["policy_qa"],
            rewritten_query=parsed.get("rewritten_query") or text,
            system_tag=parsed.get("system_tag"),
            from_city=parsed.get("from_city") or user_ctx.base_city or "上海",
            dest_city=parsed.get("dest_city") or "",
            dest_address=parsed.get("dest_address") or "",
            start_date=parsed.get("start_date") or "",
            end_date=parsed.get("end_date") or "",
            reason=parsed.get("reason") or "",
            amount=str(parsed.get("amount") or ""),
            template_type=parsed.get("template_type") or "TRAVEL_REQUEST",
        )
        return {"route": decision}
    except Exception:
        return {"route": _rule_based_route(text, user_ctx, vision)}
